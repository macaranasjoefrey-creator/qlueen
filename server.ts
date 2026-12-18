import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { requireAuth, rateLimit, type AuthRequest } from './server/middleware/auth.ts';
import {
  createSignedAssetUrl,
  resolveSafeUserPath,
  sanitizeSegment,
  verifySignedAssetUrl,
} from './server/lib/storage.ts';
import {
  calculateCreditCost,
  cancelGenerationJob,
  enqueueGenerationJob,
  getAllProviderCapabilities,
  getDefaultProviderId,
  refreshJobStatus,
} from './server/jobs/generationWorker.ts';
import {
  ProviderNotConfiguredError,
  type AspectRatio,
  type GenerationMode,
  type ProviderId,
  type VideoDuration,
  type VideoResolution,
} from './server/providers/types.ts';

const PORT = 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const geminiTextAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max video, images checked separately at 10MB
  },
});

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

// Health & Provider Capabilities
app.get('/api/health', (_req, res) => {
  const providers = getAllProviderCapabilities();
  const anyConfigured = providers.some((p) => p.configured);
  res.json({
    status: 'ok',
    product: 'QLUEEN AI',
    defaultProvider: getDefaultProviderId(),
    videoGenerationConfigured: anyConfigured,
    promptRewriterConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    providers,
  });
});

app.get('/api/providers', requireAuth, (_req, res) => {
  res.json({
    defaultProvider: getDefaultProviderId(),
    providers: getAllProviderCapabilities(),
    pricing: {
      baseDurations: { 5: 25, 6: 30, 10: 50 },
      resolutionMultipliers: { '720p': 1, '1080p': 1.5 },
      modeMultipliers: {
        text_to_video: 1,
        image_to_video: 1,
        video_to_video: 1.25,
        video_extension: 1,
      },
    },
  });
});

// Prompt Rewrite powered by Gemini 4 Hydrogen
app.post('/api/prompts/rewrite', requireAuth, rateLimit(20, 60_000), async (req: AuthRequest, res) => {
  if (!(process.env.GEMINI_API_KEY || '').trim()) {
    res.status(503).json({
      error: 'AI prompt rewriting is not configured. Please set GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const {
    positivePrompt = '',
    characterDescription = '',
    motionDescription = '',
    cameraMovement = '',
    lighting = '',
    sceneDescription = '',
    visualStyle = '',
  } = (req.body || {}) as Record<string, string>;

  const trimmedPrompt = String(positivePrompt).trim();
  if (!trimmedPrompt) {
    res.status(400).json({ error: 'Please enter a prompt before rewriting.' });
    return;
  }

  try {
    const interaction = await geminiTextAi.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are a senior cinematic director for an AI video studio. Enhance the user prompt into vivid, concrete, cohesive visual direction without adding copyrighted characters or watermarks. Keep concise, production-ready phrasing.',
      input: JSON.stringify({
        positivePrompt: trimmedPrompt.slice(0, 1500),
        characterDescription: String(characterDescription).slice(0, 500),
        motionDescription: String(motionDescription).slice(0, 500),
        cameraMovement: String(cameraMovement).slice(0, 100),
        lighting: String(lighting).slice(0, 300),
        sceneDescription: String(sceneDescription).slice(0, 500),
        visualStyle: String(visualStyle).slice(0, 100),
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            positivePrompt: { type: 'string' },
            characterDescription: { type: 'string' },
            motionDescription: { type: 'string' },
            lighting: { type: 'string' },
            sceneDescription: { type: 'string' },
          },
          required: ['positivePrompt', 'characterDescription', 'motionDescription', 'lighting', 'sceneDescription'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Empty model response');
    }
    const parsed = JSON.parse(raw) as Record<string, string>;
    res.json({
      positivePrompt: String(parsed.positivePrompt || trimmedPrompt).slice(0, 2800),
      characterDescription: String(parsed.characterDescription || characterDescription).slice(0, 900),
      motionDescription: String(parsed.motionDescription || motionDescription).slice(0, 900),
      lighting: String(parsed.lighting || lighting).slice(0, 280),
      sceneDescription: String(parsed.sceneDescription || sceneDescription).slice(0, 900),
    });
  } catch (error) {
    console.error('Prompt rewrite failed:', error);
    res.status(502).json({ error: 'Unable to rewrite prompt right now. Please try again.' });
  }
});

function handleUploadMiddleware(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction,
): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Uploaded file exceeds the maximum allowed size.' });
        return;
      }
      res.status(400).json({ error: err.message || 'Invalid file upload request.' });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to process uploaded file.',
    });
  });
}

// Secure Asset Upload (Images & Reference Videos)
app.post('/api/assets/upload', requireAuth, rateLimit(30, 60_000), handleUploadMiddleware, async (req: AuthRequest, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file selected for upload.' });
      return;
    }

    const mime = file.mimetype.toLowerCase();
    const isImage = ALLOWED_IMAGE_MIMES.has(mime);
    const isVideo = ALLOWED_VIDEO_MIMES.has(mime);

    if (!isImage && !isVideo) {
      res.status(400).json({ error: 'Unsupported file format. Use PNG, JPG, WEBP, MP4, WEBM, or MOV.' });
      return;
    }

    if (isImage && file.size > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Image size exceeds the 10 MB limit.' });
      return;
    }

    if (isVideo && file.size > 50 * 1024 * 1024) {
      res.status(400).json({ error: 'Video size exceeds the 50 MB limit.' });
      return;
    }

    const extMap: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/webp': 'webp',
      'video/mp4': 'mp4',
      'video/webm': 'webm',
      'video/quicktime': 'mov',
    };

    const ext = extMap[mime] || 'bin';
    const uid = req.user!.uid;
    const storedName = `${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const safePath = resolveSafeUserPath(uid, storedName);
    await fs.promises.writeFile(safePath, file.buffer);

    const storageUrl = createSignedAssetUrl(uid, storedName);
    res.status(201).json({
      fileName: sanitizeSegment(file.originalname).slice(0, 180) || storedName,
      fileType: isImage ? 'image' : 'video',
      mimeType: mime,
      fileSize: file.size,
      storageUrl,
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Unable to upload this media asset.' });
  }
});

// Signed Asset Streaming & Download (supports Range requests for HTML5 <video> seeking)
app.get('/api/assets/file/:uid/:fileName', (req, res) => {
  const uid = String(req.params.uid || '');
  const fileName = String(req.params.fileName || '');
  const exp = String(req.query.exp || '');
  const sig = String(req.query.sig || '');

  if (!verifySignedAssetUrl(uid, fileName, exp, sig)) {
    res.status(403).json({ error: 'Invalid or expired media signature.' });
    return;
  }

  let filePath: string;
  try {
    filePath = resolveSafeUserPath(uid, fileName);
  } catch {
    res.status(400).json({ error: 'Invalid media path.' });
    return;
  }

  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Media file not found.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentTypeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
  };
  const contentType = contentTypeMap[ext] || 'application/octet-stream';

  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeSegment(fileName)}"`);
  }

  const range = req.headers.range;
  if (range && contentType.startsWith('video/')) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= stat.size) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': stat.size,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
  });
  fs.createReadStream(filePath).pipe(res);
});

// Submit Real AI Video Generation Request
app.post('/api/generations', requireAuth, rateLimit(12, 60_000), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as {
      generationId?: string;
      provider?: ProviderId;
      mode?: GenerationMode;
      prompt?: string;
      negativePrompt?: string;
      duration?: VideoDuration;
      aspectRatio?: AspectRatio;
      resolution?: VideoResolution;
      creativityLevel?: number;
      motionStrength?: number;
      cameraMovement?: string;
      sourceAssetUrl?: string;
      referenceImageUrls?: string[];
      previousInteractionId?: string;
    };

    const generationId = sanitizeSegment(String(body.generationId || crypto.randomUUID()));
    const provider: ProviderId = body.provider === 'gemini_omni' ? 'gemini_omni' : 'kling';
    const mode: GenerationMode =
      body.mode && ['text_to_video', 'image_to_video', 'video_to_video', 'video_extension'].includes(body.mode)
        ? body.mode
        : 'text_to_video';
    const prompt = String(body.prompt || '').trim();
    const duration: VideoDuration = body.duration === 10 ? 10 : body.duration === 6 ? 6 : 5;
    const aspectRatio: AspectRatio =
      body.aspectRatio === '9:16' ? '9:16' : body.aspectRatio === '1:1' ? '1:1' : '16:9';
    const resolution: VideoResolution = body.resolution === '1080p' ? '1080p' : '720p';

    if (!prompt || prompt.length < 3) {
      res.status(400).json({ error: 'Please provide a descriptive prompt (at least 3 characters).' });
      return;
    }

    const job = await enqueueGenerationJob(provider, {
      generationId,
      userId: req.user!.uid,
      mode,
      prompt: prompt.slice(0, 3000),
      negativePrompt: body.negativePrompt ? String(body.negativePrompt).slice(0, 1000) : undefined,
      duration,
      aspectRatio,
      resolution,
      creativityLevel: Math.min(100, Math.max(0, Number(body.creativityLevel ?? 65))),
      motionStrength: Math.min(100, Math.max(0, Number(body.motionStrength ?? 60))),
      cameraMovement: body.cameraMovement ? String(body.cameraMovement).slice(0, 80) : undefined,
      sourceAssetUrl: body.sourceAssetUrl ? String(body.sourceAssetUrl) : undefined,
      referenceImageUrls: Array.isArray(body.referenceImageUrls)
        ? body.referenceImageUrls.map(String).slice(0, 4)
        : undefined,
      previousInteractionId: body.previousInteractionId ? String(body.previousInteractionId) : undefined,
    });

    res.status(202).json({
      generationId: job.generationId,
      provider: job.provider,
      providerTaskId: job.providerTaskId,
      status: job.status,
      creditCost: calculateCreditCost(duration, resolution, mode),
    });
  } catch (error) {
    if (error instanceof ProviderNotConfiguredError) {
      res.status(503).json({
        code: 'PROVIDER_NOT_CONFIGURED',
        error: 'Video generation is not configured. Please configure an AI video provider.',
      });
      return;
    }
    console.error('Generation submission failed:', error);
    const msg = error instanceof Error ? error.message : 'Video generation failed. Please try again.';
    res.status(400).json({ error: msg });
  }
});

// Poll Generation Job Status
app.get('/api/generations/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const job = await refreshJobStatus(String(req.params.id || ''), req.user!.uid);
    if (!job) {
      res.status(404).json({ error: 'Generation job not found.' });
      return;
    }
    res.json(job);
  } catch (error) {
    console.error('Generation status check failed:', error);
    res.status(500).json({ error: 'Unable to retrieve generation status.' });
  }
});

// Cancel Generation Job
app.post('/api/generations/:id/cancel', requireAuth, (req: AuthRequest, res) => {
  const job = cancelGenerationJob(String(req.params.id || ''), req.user!.uid);
  if (!job) {
    res.status(404).json({ error: 'Generation job not found.' });
    return;
  }
  res.json(job);
});

// Prevent unmatched /api/* routes or Express errors from falling through to Vite SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled API error:', err);
  if (err instanceof SyntaxError && 'status' in err) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  const message = err instanceof Error && err.message ? err.message : 'Internal server error.';
  res.status(500).json({ error: message });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QLUEEN AI studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
