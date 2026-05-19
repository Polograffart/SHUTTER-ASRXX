/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Upload, 
  FileText, 
  Trash2, 
  Download, 
  Play, 
  CheckCircle2, 
  AlertCircle, 
  Loader2,
  Image as ImageIcon,
  Video as VideoIcon,
  Eye,
  X,
  Bug
} from 'lucide-react';
import { FileMetadata, SHUTTERSTOCK_CATEGORIES } from './types';
import { analyzeMedia } from './services/geminiService';

const MAX_FILES = 50;
const IDEAL_FILES = 40;

const FALLBACK_KEYWORDS = [
  "stock", "image", "content", "visual", "media", "professional", "high quality", "shutterstock", "contributor",
  "creative", "digital", "asset", "photography", "videography", "art", "design", "background", "concept",
  "modern", "style", "view", "scene", "composition", "detail", "close up", "outdoor", "indoor", "studio",
  "lighting", "color", "vibrant", "abstract", "texture", "pattern", "element", "object", "subject", "focus",
  "sharp", "clear", "clean", "minimal", "simple", "elegant", "beautiful", "scenic", "nature", "people", "business"
];

export default function App() {
  const [files, setFiles] = useState<FileMetadata[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showPreview, setShowPreview] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateMetadata = (metadata: Partial<FileMetadata>): { description: string, keywords: string, category: string } => {
    // 1. Clean Description
    let description = (metadata.description || "").trim();
    description = description.replace(/[""]/g, "'"); // Replace double quotes with single
    
    // Ensure min 10 words
    const wordCount = description.split(/\s+/).filter(w => w.length > 0).length;
    if (wordCount < 10) {
      if (description.length === 0) {
        description = "High quality professional stock content for creative projects and commercial use.";
      } else {
        description = description + " suitable for professional creative projects and commercial use.";
      }
    }
    if (description.length > 200) description = description.substring(0, 197) + "...";

    // 2. Clean Keywords
    let keywordsArr = (metadata.keywords || "")
      .split(',')
      .map(k => k.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '')) // Alphanumeric only
      .filter(k => k.length > 0);
    
    // Remove duplicates
    keywordsArr = Array.from(new Set(keywordsArr));

    // Pad keywords if less than 45
    if (keywordsArr.length < 45) {
      const extraNeeded = 45 - keywordsArr.length;
      const pool = FALLBACK_KEYWORDS.filter(k => !keywordsArr.includes(k));
      keywordsArr = [...keywordsArr, ...pool.slice(0, extraNeeded)];
    }

    // Limit to 50
    if (keywordsArr.length > 50) keywordsArr = keywordsArr.slice(0, 50);

    const keywords = keywordsArr.join(',');

    // 3. Clean Category
    let category = (metadata.category || "business").toLowerCase();
    const validCategories = SHUTTERSTOCK_CATEGORIES.map(c => c.toLowerCase());
    
    if (!validCategories.includes(category)) {
      const found = SHUTTERSTOCK_CATEGORIES.find(c => category.includes(c.toLowerCase()));
      category = found ? found.toLowerCase() : "business";
    }

    return { description, keywords, category };
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement> | React.DragEvent) => {
    let uploadedFiles: File[] = [];
    if ('files' in e.target && e.target.files) {
      uploadedFiles = Array.from(e.target.files);
    } else if ('dataTransfer' in e && e.dataTransfer.files) {
      uploadedFiles = Array.from(e.dataTransfer.files);
    }

    const validFiles = uploadedFiles.filter(file => {
      const ext = file.name.split('.').pop()?.toLowerCase();
      return ['eps', 'ai', 'jpg', 'jpeg', 'png', 'mp4', 'mov'].includes(ext || '');
    });

    if (files.length + validFiles.length > MAX_FILES) {
      alert(`Maximum ${MAX_FILES} files allowed.`);
      return;
    }

    const newFiles: FileMetadata[] = validFiles.map(file => {
      const ext = file.name.split('.').pop()?.toLowerCase();
      const isIllustration = ['eps', 'ai'].includes(ext || '');
      
      return {
        id: Math.random().toString(36).substr(2, 9),
        filename: file.name,
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'pending',
        editorial: 'no',
        matureContent: 'no',
        illustration: isIllustration ? 'yes' : 'no'
      };
    });

    setFiles(prev => [...prev, ...newFiles]);
  };

  const removeFile = (id: string) => {
    setFiles(prev => {
      const fileToRemove = prev.find(f => f.id === id);
      if (fileToRemove) URL.revokeObjectURL(fileToRemove.previewUrl);
      return prev.filter(f => f.id !== id);
    });
  };

  const captureVideoFrame = (file: File): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.src = URL.createObjectURL(file);
      video.muted = true;
      video.playsInline = true;
      
      video.onloadeddata = () => {
        video.currentTime = Math.min(1, video.duration / 2); // Capture at 1s or middle
      };

      video.onseeked = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = video.videoWidth * scale;
        canvas.height = video.videoHeight * scale;
        
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        const base64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
        URL.revokeObjectURL(video.src);
        resolve({ base64, mimeType: 'image/jpeg' });
      };

      video.onerror = reject;
    });
  };

  const fileToBase64 = (file: File): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64 = (reader.result as string).split(',')[1];
        resolve({ base64, mimeType: file.type || 'image/jpeg' });
      };
      reader.onerror = reject;
    });
  };

  const processFiles = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    setProgress(0);

    const pendingFiles = files.filter(f => f.status === 'pending');
    let completed = 0;

    for (const fileMeta of pendingFiles) {
      setFiles(prev => prev.map(f => f.id === fileMeta.id ? { ...f, status: 'processing' } : f));

      try {
        let mediaData;
        if (fileMeta.file.type.startsWith('video/')) {
          mediaData = await captureVideoFrame(fileMeta.file);
        } else {
          mediaData = await fileToBase64(fileMeta.file);
        }

        const analysis = await analyzeMedia(fileMeta.file, mediaData.base64, mediaData.mimeType);
        const validated = validateMetadata(analysis);
        
        setFiles(prev => prev.map(f => f.id === fileMeta.id ? { 
          ...f, 
          status: 'completed',
          description: validated.description,
          keywords: validated.keywords,
          category: validated.category
        } : f));
      } catch (error) {
        setFiles(prev => prev.map(f => f.id === fileMeta.id ? { 
          ...f, 
          status: 'error',
          error: 'Analysis failed'
        } : f));
      }

      completed++;
      setProgress((completed / pendingFiles.length) * 100);
    }

    setIsProcessing(false);
  };

  const generateCSV = () => {
    const headers = ['Filename', 'Description', 'Keywords', 'Categories', 'Editorial', 'Mature content', 'Illustration'];
    const rows = files
      .filter(f => f.status === 'completed')
      .map(f => {
        // Double quote everything and escape internal double quotes
        const escape = (str: string) => `"${(str || "").replace(/"/g, '""')}"`;
        return [
          f.filename, // Filename usually doesn't need quotes if it has no commas
          escape(f.description || ""),
          escape(f.keywords || ""),
          escape(f.category || "business"),
          f.editorial,
          f.matureContent,
          f.illustration
        ];
      });

    return [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  };

  const downloadCSV = () => {
    const csvContent = generateCSV();
    const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvContent], { type: 'text/csv;charset=utf-8;' }); // UTF-8 BOM
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `shutterstock_metadata_${new Date().getTime()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const loadDemo = () => {
    const demoFiles: FileMetadata[] = [
      {
        id: 'demo-1',
        filename: 'sunset_beach.jpg',
        file: new File([], 'sunset_beach.jpg'),
        previewUrl: 'https://picsum.photos/seed/sunset/200/200',
        status: 'completed',
        editorial: 'no',
        matureContent: 'no',
        illustration: 'no',
        description: 'Beautiful tropical sunset over the calm ocean with palm trees and golden sky with white sand beach',
        keywords: 'sunset,beach,ocean,tropical,nature,golden hour,sea,palm trees,landscape,summer,vacation,travel,serenity,horizon,sky,clouds,water,sand,island,paradise,exotic,relaxation,evening,dusk,twilight,beauty,scenic,orange,red,yellow,vibrant,colorful,peaceful,calm,tranquil,tourism,destination,coastal,shore,waves,reflection,outdoors,horizontal,no people,high quality',
        category: 'nature'
      },
      {
        id: 'demo-2',
        filename: 'business_meeting.mp4',
        file: new File([], 'business_meeting.mp4', { type: 'video/mp4' }),
        previewUrl: '',
        status: 'completed',
        editorial: 'no',
        matureContent: 'no',
        illustration: 'no',
        description: 'Professional business team having a productive meeting in a modern office space discussing the future project strategy',
        keywords: 'business,meeting,office,team,professional,corporate,collaboration,working,people,colleagues,modern,workplace,success,strategy,discussion,leadership,group,diversity,multi-ethnic,technology,laptop,documents,communication,brainstorming,planning,startup,career,employment,management,partnership,interaction,indoor,daylight,creative,productivity,cooperation,executive,presentation,finance,economy,growth,development,training,workshop,seminar,conference,table,sitting,talking',
        category: 'business'
      }
    ];
    setFiles(prev => [...prev, ...demoFiles]);
  };

  return (
    <div className="min-h-screen bg-[#0a0a0c] text-slate-200 font-sans p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
              Shutterstock Metadata Tool
            </h1>
            <p className="text-slate-500 mt-1">Auto-generate metadata for your stock content using AI</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setDebugMode(!debugMode)}
              className={`p-2 rounded-lg transition-colors ${debugMode ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}
              title="Toggle Debug Mode"
            >
              <Bug size={18} />
            </button>
            {files.length > 0 && (
              <button
                onClick={() => {
                  files.forEach(f => URL.revokeObjectURL(f.previewUrl));
                  setFiles([]);
                }}
                className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors font-medium"
                title="Delete All Files"
              >
                <Trash2 size={18} />
                <span className="hidden sm:inline">Clear All</span>
              </button>
            )}
            {files.length === 0 && (
              <button
                onClick={loadDemo}
                className="flex items-center gap-2 px-4 py-2 border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-lg transition-colors font-medium"
              >
                Load Demo
              </button>
            )}
            {files.some(f => f.status === 'completed') && (
              <>
                <button
                  onClick={() => setShowPreview(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors font-medium"
                >
                  <Eye size={18} />
                  Preview CSV
                </button>
                <button
                  onClick={downloadCSV}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors font-medium"
                >
                  <Download size={18} />
                  Download CSV
                </button>
              </>
            )}
            <button
              onClick={processFiles}
              disabled={isProcessing || files.filter(f => f.status === 'pending').length === 0}
              className="flex items-center gap-2 px-6 py-2 bg-white text-black hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors font-bold"
            >
              {isProcessing ? <Loader2 className="animate-spin" size={18} /> : <Play size={18} />}
              Analyze / Process
            </button>
          </div>
        </header>

        {/* Upload Area */}
        <section 
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); handleFileUpload(e); }}
          className="relative group"
        >
          <div 
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-800 group-hover:border-indigo-500/50 bg-slate-900/30 rounded-2xl p-12 flex flex-col items-center justify-center cursor-pointer transition-all"
          >
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileUpload} 
              multiple 
              className="hidden" 
              accept=".eps,.ai,.jpg,.jpeg,.png,.mp4,.mov"
            />
            <div className="w-16 h-16 bg-indigo-500/10 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <Upload className="text-indigo-400" size={32} />
            </div>
            <h3 className="text-xl font-semibold mb-2">Drag & Drop files here</h3>
            <p className="text-slate-500 text-center max-w-md">
              Support for .EPS, .AI, .JPG, .PNG, .MP4, .MOV. 
              <br />
              <span className="text-indigo-400/80">Ideal: 40 files</span> | Max: 50 files
            </p>
          </div>
        </section>

        {/* Progress Bar */}
        {isProcessing && (
          <div className="space-y-2">
            <div className="flex justify-between text-sm font-medium">
              <span>Processing files...</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <motion.div 
                className="h-full bg-indigo-500"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Results Table */}
        <section className="bg-slate-900/20 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/50 border-b border-slate-800">
                  <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider">Preview / Filename</th>
                  <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider">Description</th>
                  <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider">Keywords</th>
                  <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider">Category</th>
                  {debugMode && (
                    <>
                      <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider">Ed.</th>
                      <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider">Mat.</th>
                      <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider">Ill.</th>
                    </>
                  )}
                  <th className="p-4 font-semibold text-slate-400 text-sm uppercase tracking-wider w-20">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                <AnimatePresence mode="popLayout">
                  {files.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-12 text-center text-slate-600 italic">
                        No files uploaded yet. Upload some files to get started.
                      </td>
                    </tr>
                  ) : (
                    files.map((file) => (
                      <motion.tr 
                        key={file.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="hover:bg-slate-800/20 transition-colors group"
                      >
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="relative w-12 h-12 rounded-lg bg-slate-800 overflow-hidden flex-shrink-0">
                              {file.file.type.startsWith('video/') || file.filename.toLowerCase().endsWith('.mp4') || file.filename.toLowerCase().endsWith('.mov') ? (
                                <div className="w-full h-full flex items-center justify-center">
                                  <VideoIcon size={20} className="text-slate-500" />
                                </div>
                              ) : file.filename.toLowerCase().endsWith('.eps') || file.filename.toLowerCase().endsWith('.ai') ? (
                                <div className="w-full h-full flex items-center justify-center">
                                  <FileText size={20} className="text-slate-500" />
                                </div>
                              ) : (
                                <img 
                                  src={file.previewUrl} 
                                  alt="" 
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                              {file.status === 'processing' && (
                                <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                                  <Loader2 className="animate-spin text-indigo-400" size={16} />
                                </div>
                              )}
                              {file.status === 'completed' && (
                                <div className="absolute bottom-0 right-0 p-0.5 bg-green-500 rounded-tl-lg">
                                  <CheckCircle2 size={10} className="text-white" />
                                </div>
                              )}
                            </div>
                            <span className="text-sm font-medium truncate max-w-[150px]" title={file.filename}>
                              {file.filename}
                            </span>
                          </div>
                        </td>
                        <td className="p-4">
                          {file.status === 'completed' ? (
                            <div className="space-y-1">
                              <p className={`text-sm line-clamp-2 ${debugMode && (file.description?.length || 0) < 50 ? 'text-red-400 font-bold' : 'text-slate-300'}`}>
                                {file.description}
                              </p>
                              {debugMode && (
                                <div className="text-[10px] text-slate-500 flex gap-2">
                                  <span>Chars: {file.description?.length}</span>
                                  <span>Words: {file.description?.split(' ').length}</span>
                                </div>
                              )}
                            </div>
                          ) : file.status === 'error' ? (
                            <span className="text-red-400 text-xs flex items-center gap-1">
                              <AlertCircle size={14} /> Error processing
                            </span>
                          ) : (
                            <span className="text-slate-600 text-xs italic">Pending analysis...</span>
                          )}
                        </td>
                        <td className="p-4">
                          {file.status === 'completed' ? (
                            <div className="space-y-1">
                              <p className={`text-xs line-clamp-2 ${debugMode && (file.keywords?.split(',').length || 0) < 45 ? 'text-red-400 font-bold' : 'text-slate-400'}`}>
                                {file.keywords}
                              </p>
                              {debugMode && (
                                <div className="text-[10px] text-slate-500">
                                  <span>Count: {file.keywords?.split(',').length}</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-600 text-xs italic">—</span>
                          )}
                        </td>
                        <td className="p-4">
                          {file.status === 'completed' ? (
                            <span className="inline-flex items-center px-2 py-1 rounded-md bg-indigo-500/10 text-indigo-400 text-xs font-medium">
                              {file.category}
                            </span>
                          ) : (
                            <span className="text-slate-600 text-xs italic">—</span>
                          )}
                        </td>
                        {debugMode && (
                          <>
                            <td className="p-4 text-xs font-mono">{file.editorial}</td>
                            <td className="p-4 text-xs font-mono">{file.matureContent}</td>
                            <td className="p-4 text-xs font-mono">{file.illustration}</td>
                          </>
                        )}
                        <td className="p-4">
                          <button 
                            onClick={() => removeFile(file.id)}
                            className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all"
                            title="Delete File"
                          >
                            <Trash2 size={18} />
                          </button>
                        </td>
                      </motion.tr>
                    ))
                  )}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </section>

        {/* Info Footer */}
        <footer className="text-center text-slate-600 text-sm pb-8">
          <p>Tip: Ensure your files are high quality and free of watermarks for best AI analysis results.</p>
          <p className="mt-1">Shutterstock Auto Metadata Generator © 2026</p>
        </footer>
      </div>

      {/* CSV Preview Modal */}
      <AnimatePresence>
        {showPreview && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[80vh] flex flex-col shadow-2xl"
            >
              <div className="p-6 border-b border-slate-800 flex items-center justify-between">
                <h2 className="text-xl font-bold flex items-center gap-2">
                  <Eye className="text-indigo-400" />
                  CSV Export Preview
                </h2>
                <button 
                  onClick={() => setShowPreview(false)}
                  className="p-2 hover:bg-slate-800 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="p-6 overflow-auto font-mono text-xs text-slate-400 bg-black/30 whitespace-pre">
                {generateCSV()}
              </div>
              <div className="p-6 border-t border-slate-800 flex justify-end gap-3">
                <button 
                  onClick={() => setShowPreview(false)}
                  className="px-4 py-2 text-slate-400 hover:text-white transition-colors"
                >
                  Close
                </button>
                <button 
                  onClick={() => { downloadCSV(); setShowPreview(false); }}
                  className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors font-bold flex items-center gap-2"
                >
                  <Download size={18} />
                  Download CSV
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
