import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createServer } from 'http';
import { Server } from 'socket.io';
import multer from 'multer';
import path from 'path';
import fs from 'fs-extra';
import { v4 as uuidv4 } from 'uuid';
import puppeteer from 'puppeteer';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import cors from 'cors';

// Set ffmpeg path
if (ffmpegStatic) {
  ffmpeg.setFfmpegPath(ffmpegStatic);
}

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' }
});

const PORT = 3000;
const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
const OUTPUT_DIR = path.join(process.cwd(), 'outputs');
const TEMP_DIR = path.join(process.cwd(), 'temp');

// Ensure directories exist
fs.ensureDirSync(UPLOAD_DIR);
fs.ensureDirSync(OUTPUT_DIR);
fs.ensureDirSync(TEMP_DIR);

app.use(cors());
app.use(express.json());
app.use('/outputs', express.static(OUTPUT_DIR));

const upload = multer({ dest: UPLOAD_DIR });

// Socket.io connection
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
});

app.post('/api/convert', upload.single('file'), async (req, res) => {
  const file = req.file;
  const { fps = 60, duration = 5, format = 'mp4', socketId } = req.body;

  if (!file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const jobId = uuidv4();
  const jobTempDir = path.join(TEMP_DIR, jobId);
  const outputFile = path.join(OUTPUT_DIR, `${jobId}.${format}`);
  
  await fs.ensureDir(jobTempDir);

  const emitProgress = (status: string, progress: number) => {
    if (socketId) {
      io.to(socketId).emit('progress', { status, progress });
    }
  };

  try {
    emitProgress('Initializing browser...', 0);
    
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
    
    // Read the uploaded HTML file
    const htmlContent = await fs.readFile(file.path, 'utf-8');
    
    // Inject our time-mocking script before the page loads
    await page.evaluateOnNewDocument((fpsValue) => {
      const w = window as any;
      w.__frameTime = 0;
      w.__fps = fpsValue;
      
      Date.now = () => w.__frameTime;
      performance.now = () => w.__frameTime;
      
      w.__rafQueue = [];
      window.requestAnimationFrame = (cb) => {
        w.__rafQueue.push(cb);
        return w.__rafQueue.length;
      };
      
      w.__advanceFrame = () => {
        w.__frameTime += 1000 / w.__fps;
        
        // Advance CSS and Web Animations
        document.getAnimations().forEach(anim => {
          anim.pause();
          anim.currentTime = w.__frameTime;
        });

        // Advance RAF
        const queue = w.__rafQueue;
        w.__rafQueue = [];
        queue.forEach((cb: any) => {
          try { cb(w.__frameTime); } catch(e) { console.error(e); }
        });
      };
    }, Number(fps));

    emitProgress('Loading HTML...', 5);
    await page.setContent(htmlContent, { waitUntil: 'networkidle0' });

    const totalFrames = Number(fps) * Number(duration);
    
    emitProgress('Capturing frames...', 10);
    
    for (let i = 1; i <= totalFrames; i++) {
      // Advance frame
      await page.evaluate(() => {
        const w = window as any;
        if (w.__advanceFrame) {
          w.__advanceFrame();
        }
      });
      
      // Take screenshot
      const framePath = path.join(jobTempDir, `frame-${String(i).padStart(5, '0')}.png`);
      await page.screenshot({ path: framePath, type: 'png' });
      
      if (i % 10 === 0 || i === totalFrames) {
        emitProgress('Capturing frames...', 10 + Math.floor((i / totalFrames) * 40)); // 10% to 50%
      }
    }

    await browser.close();

    emitProgress(`Encoding ${format.toUpperCase()}...`, 50);

    // Encode with FFmpeg
    await new Promise((resolve, reject) => {
      let command = ffmpeg()
        .input(path.join(jobTempDir, 'frame-%05d.png'))
        .inputFPS(Number(fps));

      if (format === 'mp4') {
        command = command
          .outputOptions([
            '-c:v libx264',
            '-preset veryslow',
            '-crf 0', // Lossless
            '-pix_fmt yuv420p'
          ])
          .output(outputFile);
      } else if (format === 'gif') {
        // High quality GIF
        command = command
          .complexFilter([
            'split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle'
          ])
          .output(outputFile);
      }

      command
        .on('progress', (progressInfo) => {
          if (progressInfo.percent) {
            emitProgress(`Encoding ${format.toUpperCase()}...`, 50 + Math.floor(progressInfo.percent / 2));
          }
        })
        .on('end', resolve)
        .on('error', reject)
        .run();
    });

    emitProgress('Complete!', 100);
    
    // Cleanup
    await fs.remove(file.path);
    await fs.remove(jobTempDir);

    res.json({ 
      success: true, 
      url: `/outputs/${jobId}.${format}`,
      jobId
    });

  } catch (error: any) {
    console.error('Conversion error:', error);
    emitProgress('Error occurred', 0);
    res.status(500).json({ error: error.message });
    
    // Cleanup on error
    await fs.remove(file.path).catch(() => {});
    await fs.remove(jobTempDir).catch(() => {});
  }
});

async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
