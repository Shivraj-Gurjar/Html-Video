import React, { useState, useRef, useEffect } from 'react';
import { Upload, Video, Image as ImageIcon, Loader2, Download, Settings } from 'lucide-react';
import { io, Socket } from 'socket.io-client';

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [duration, setDuration] = useState<number>(5);
  const [format, setFormat] = useState<'mp4' | 'gif'>('mp4');
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  const socketRef = useRef<Socket | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Connect to Socket.IO
    socketRef.current = io();
    
    socketRef.current.on('progress', (data: { status: string; progress: number }) => {
      setStatus(data.status);
      setProgress(data.progress);
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.name.endsWith('.html')) {
      setFile(droppedFile);
      setResultUrl(null);
      setError(null);
    } else {
      setError('Please upload a valid .html file.');
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setResultUrl(null);
      setError(null);
    }
  };

  const handleConvert = async () => {
    if (!file) return;
    
    setIsProcessing(true);
    setProgress(0);
    setStatus('Uploading file...');
    setError(null);
    setResultUrl(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('fps', fps.toString());
    formData.append('duration', duration.toString());
    formData.append('format', format);
    if (socketRef.current) {
      formData.append('socketId', socketRef.current.id || '');
    }

    try {
      const response = await fetch('/api/convert', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Conversion failed');
      }

      setResultUrl(data.url);
      setStatus('Complete!');
      setProgress(100);
    } catch (err: any) {
      setError(err.message);
      setStatus('Error');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        
        <header className="text-center space-y-4">
          <h1 className="text-4xl font-bold tracking-tight text-white">HTML to Video Converter</h1>
          <p className="text-zinc-400">Convert your HTML animations into pristine, lossless MP4 or high-quality GIF.</p>
        </header>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-xl">
          
          {/* Upload Area */}
          <div 
            className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors cursor-pointer
              ${file ? 'border-indigo-500 bg-indigo-500/10' : 'border-zinc-700 hover:border-zinc-500 hover:bg-zinc-800/50'}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden" 
              accept=".html" 
              onChange={handleFileSelect}
            />
            
            <div className="flex flex-col items-center space-y-4 pointer-events-none">
              <div className="p-4 bg-zinc-800 rounded-full">
                <Upload className="w-8 h-8 text-zinc-400" />
              </div>
              {file ? (
                <div>
                  <p className="text-lg font-medium text-white">{file.name}</p>
                  <p className="text-sm text-zinc-400">{(file.size / 1024).toFixed(2)} KB</p>
                </div>
              ) : (
                <div>
                  <p className="text-lg font-medium text-white">Drag & drop your HTML file here</p>
                  <p className="text-sm text-zinc-400">or click to browse</p>
                </div>
              )}
            </div>
          </div>

          {/* Settings */}
          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <label className="flex items-center space-x-2 text-sm font-medium text-zinc-300">
                <Settings className="w-4 h-4" />
                <span>Framerate (FPS)</span>
              </label>
              <select 
                value={fps} 
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-4 py-2.5 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
                disabled={isProcessing}
              >
                <option value={30}>30 FPS</option>
                <option value={60}>60 FPS</option>
                <option value={120}>120 FPS</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="flex items-center space-x-2 text-sm font-medium text-zinc-300">
                <Settings className="w-4 h-4" />
                <span>Duration (Seconds)</span>
              </label>
              <input 
                type="number" 
                min="1" 
                max="60"
                value={duration} 
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-4 py-2.5 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
                disabled={isProcessing}
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center space-x-2 text-sm font-medium text-zinc-300">
                <Settings className="w-4 h-4" />
                <span>Output Format</span>
              </label>
              <div className="flex rounded-lg bg-zinc-800 p-1">
                <button
                  onClick={() => setFormat('mp4')}
                  disabled={isProcessing}
                  className={`flex-1 flex items-center justify-center space-x-2 py-1.5 rounded-md text-sm font-medium transition-colors
                    ${format === 'mp4' ? 'bg-zinc-700 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                >
                  <Video className="w-4 h-4" />
                  <span>MP4</span>
                </button>
                <button
                  onClick={() => setFormat('gif')}
                  disabled={isProcessing}
                  className={`flex-1 flex items-center justify-center space-x-2 py-1.5 rounded-md text-sm font-medium transition-colors
                    ${format === 'gif' ? 'bg-zinc-700 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>GIF</span>
                </button>
              </div>
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-8">
            <button
              onClick={handleConvert}
              disabled={!file || isProcessing}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-medium py-3 rounded-xl transition-colors flex items-center justify-center space-x-2"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <span>Convert to {format.toUpperCase()}</span>
              )}
            </button>
          </div>

          {/* Progress Bar */}
          {isProcessing && (
            <div className="mt-6 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-zinc-400">{status}</span>
                <span className="text-indigo-400 font-medium">{progress}%</span>
              </div>
              <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-indigo-500 transition-all duration-300 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="mt-6 p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Result */}
          {resultUrl && !isProcessing && (
            <div className="mt-6 p-6 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex flex-col items-center space-y-4">
              <div className="text-emerald-400 font-medium flex items-center space-x-2">
                <span>Conversion Successful!</span>
              </div>
              
              {format === 'mp4' ? (
                <video 
                  src={resultUrl} 
                  controls 
                  className="w-full max-w-lg rounded-lg shadow-lg border border-zinc-800"
                />
              ) : (
                <img 
                  src={resultUrl} 
                  alt="Converted GIF" 
                  className="w-full max-w-lg rounded-lg shadow-lg border border-zinc-800"
                />
              )}

              <a 
                href={resultUrl} 
                download={`converted.${format}`}
                className="flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 rounded-lg font-medium transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download {format.toUpperCase()}</span>
              </a>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
