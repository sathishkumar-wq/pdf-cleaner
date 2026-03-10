
import React, { useState, useEffect, useRef } from 'react';
import { SelectionMode, RemovalPattern, ProcessingState, Rect } from './types';
import { sanitizePDFContent } from './services/api';
import { SettingsModal } from './components/SettingsModal';
import { 
  FileIcon, 
  CheckIcon, 
  DownloadIcon, 
  AlertIcon, 
  LoadingIcon,
  BoxSelectIcon,
  TextSelectIcon,
  TableIcon,
  TrashIcon,
  SettingsIcon
} from './components/Icons';

declare const pdfjsLib: any;

const App: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [patterns, setPatterns] = useState<RemovalPattern[]>([]);
  const [mode, setMode] = useState<SelectionMode>(SelectionMode.BOX);
  const [state, setState] = useState<ProcessingState>({
    status: 'idle',
    progress: 0,
    error: null,
    resultUrl: null
  });
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [apiKey, setApiKey] = useState('');

  const [pdfPage, setPdfPage] = useState<any>(null);
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 0, height: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [currentRect, setCurrentRect] = useState<Rect | null>(null);

  useEffect(() => {
    if (typeof pdfjsLib !== 'undefined') {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const storedKey = localStorage.getItem('gemini_api_key');
    if (storedKey) setApiKey(storedKey);
  }, []);

  const handleSaveKey = (key: string) => {
    setApiKey(key);
    localStorage.setItem('gemini_api_key', key);
  };

  const loadPdfFirstPage = async (pdfFile: File) => {
    try {
      const arrayBuffer = await pdfFile.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdf = await loadingTask.promise;
      const page = await pdf.getPage(1);
      setPdfPage(page);

      // Fixed scaling as requested: 90% of original size
      // This ensures the document is readable and not artificially shrunk to fit the viewport height
      const scale = 0.9;

      const viewport = page.getViewport({ scale: scale });
      setCanvasDimensions({ width: viewport.width, height: viewport.height });

      setTimeout(() => {
        const canvas = canvasRef.current;
        if (canvas) {
          const context = canvas.getContext('2d');
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          page.render({ canvasContext: context, viewport }).promise;
        }
      }, 50);
    } catch (err) {
      setState(s => ({ ...s, error: 'Initialization Error: PDF structure unreadable. Ensure file integrity.' }));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      if (selectedFile.type !== 'application/pdf') {
        setState(s => ({ ...s, error: 'Validation Error: File must be a valid PDF document.' }));
        return;
      }
      setFile(selectedFile);
      setPatterns([]);
      setState({ status: 'idle', progress: 0, error: null, resultUrl: null });
      setStatusMessage('');
      loadPdfFirstPage(selectedFile);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!overlayRef.current || state.status !== 'idle' || !file) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (mode === SelectionMode.TEXT) {
      handleTextClick(x, y);
      return;
    }

    setIsDrawing(true);
    setStartPos({ x, y });
    setCurrentRect({ x, y, width: 0, height: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDrawing || !overlayRef.current) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setCurrentRect({
      x: Math.min(x, startPos.x),
      y: Math.min(y, startPos.y),
      width: Math.abs(x - startPos.x),
      height: Math.abs(y - startPos.y)
    });
  };

  const handleMouseUp = () => {
    if (!isDrawing || !currentRect) return;
    setIsDrawing(false);
    
    if (currentRect.width > 2 && currentRect.height > 2) {
      const newPattern: RemovalPattern = {
        id: Math.random().toString(36).substr(2, 9),
        type: mode,
        rect: currentRect,
        pageWidth: canvasDimensions.width,
        pageHeight: canvasDimensions.height
      };
      setPatterns(prev => [...prev, newPattern]);
      setState(s => ({ ...s, error: null }));
    }
    setCurrentRect(null);
  };

  const handleTextClick = async (x: number, y: number) => {
    if (!pdfPage) return;
    try {
      const textContent = await pdfPage.getTextContent();
      // Calculate the exact scale used for rendering to map coordinates correctly
      const exactScale = canvasDimensions.width / pdfPage.getViewport({scale: 1}).width;
      const currentViewport = pdfPage.getViewport({ scale: exactScale });

      for (const item of textContent.items) {
        const tx = pdfjsLib.Util.transform(currentViewport.transform, item.transform);
        const itemX = tx[4];
        const itemY = currentViewport.height - tx[5] - (item.height * exactScale); 
        const itemW = item.width * exactScale;
        const itemH = (item.height || 10) * exactScale;

        if (x >= itemX && x <= itemX + itemW && y >= itemY && y <= itemY + itemH) {
          const newPattern: RemovalPattern = {
            id: Math.random().toString(36).substr(2, 9),
            type: SelectionMode.TEXT,
            content: item.str,
            rect: { x: itemX, y: itemY, width: itemW, height: itemH },
            pageWidth: canvasDimensions.width,
            pageHeight: canvasDimensions.height
          };
          setPatterns(prev => [...prev, newPattern]);
          setState(s => ({ ...s, error: null }));
          break;
        }
      }
    } catch (err) {
      console.error('Text item detection failed', err);
    }
  };

  const removePattern = (id: string) => {
    setPatterns(prev => prev.filter(p => p.id !== id));
  };

  const handleProcess = async () => {
    if (!file || patterns.length === 0) {
      setState(s => ({ ...s, error: 'Required: Define at least one content pattern to strip.' }));
      return;
    }

    setState(s => ({ ...s, status: 'processing', progress: 5, error: null, resultUrl: null }));
    setStatusMessage('Booting Sanitization Engine...');
    
    let progressTimer: any = null;

    try {
      progressTimer = setInterval(() => {
        setState(s => {
          if (s.progress < 25) {
            setStatusMessage('Analyzing Page 1 Geometries...');
            return { ...s, progress: Math.min(25, s.progress + 2) };
          }
          if (s.progress < 90) return s;
          return s;
        });
      }, 500);

      const resultBlob = await sanitizePDFContent(file, patterns, (progress) => {
        setState(s => ({ ...s, progress: Math.max(s.progress, progress) }));
        setStatusMessage(`Scanning Page Layers: ${progress}%`);
      });

      if (progressTimer) clearInterval(progressTimer);

      setStatusMessage('Finalizing Reconstruction & Stream Integrity...');
      setState(s => ({ ...s, progress: 99 }));
      
      await new Promise(r => setTimeout(r, 800));

      const url = URL.createObjectURL(resultBlob);
      
      setState({ 
        status: 'completed', 
        progress: 100, 
        error: null, 
        resultUrl: url 
      });
      setStatusMessage('Batch Process Successfully Terminated.');

    } catch (err: any) {
      if (progressTimer) clearInterval(progressTimer);
      setState({ 
        status: 'error', 
        progress: 0, 
        error: err.message || 'Fatal Engine Error: Batch process aborted.', 
        resultUrl: null 
      });
      setStatusMessage('Job Aborted.');
    }
  };

  const handleDownload = () => {
    if (state.resultUrl) {
      const a = document.createElement('a');
      a.href = state.resultUrl;
      a.download = `Sanitized_${file?.name || 'document.pdf'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const handleReset = () => {
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    setFile(null);
    setPatterns([]);
    setState({ status: 'idle', progress: 0, error: null, resultUrl: null });
    setStatusMessage('');
  };

  return (
    <div className="min-h-screen bg-[#f1f5f9] flex flex-col antialiased">
      {/* Navbar */}
      <nav className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between shadow-sm sticky top-0 z-50 h-16 shrink-0">
        <div className="flex items-center gap-3">
          <button 
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="p-2 hover:bg-slate-100 rounded-lg text-slate-500"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div className="flex items-center gap-3">
            <div className="bg-slate-900 p-1.5 rounded-lg shadow-md">
              <TrashIcon className="text-white w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-900 tracking-tight leading-none hidden sm:block">PDF Unwanted Content Remover</h1>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            title="API Settings"
          >
            <SettingsIcon className="w-5 h-5" />
          </button>
          {file && (
            <div className="hidden md:flex flex-col items-end border-r border-slate-100 pr-4">
              <span className="text-xs font-bold text-slate-900 truncate max-w-[150px]">{file.name}</span>
            </div>
          )}
          <label className="cursor-pointer bg-slate-900 text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-black transition-all shadow-md active:scale-95 flex items-center gap-2">
            <FileIcon className="w-4 h-4" />
            <span className="hidden sm:inline">IMPORT PDF</span>
            <input type="file" className="hidden" accept=".pdf" onChange={handleFileChange} />
          </label>
        </div>
      </nav>

      <main className="flex-1 flex overflow-hidden w-full">
        {/* Collapsible Sidebar */}
        <aside 
          className={`bg-white border-r border-slate-200 flex flex-col shadow-sm transition-all duration-300 ${
            isSidebarCollapsed ? 'w-[40px]' : 'w-80'
          }`}
        >
          {/* Tools */}
          <div className={`p-2 border-b border-slate-100 flex flex-col gap-2 ${isSidebarCollapsed ? 'items-center' : ''}`}>
             {!isSidebarCollapsed && <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-2 px-2 mt-2">Tools</h2>}
            {[
              { id: SelectionMode.BOX, icon: BoxSelectIcon, label: 'Box' },
              { id: SelectionMode.TEXT, icon: TextSelectIcon, label: 'Text' },
              { id: SelectionMode.TABLE, icon: TableIcon, label: 'Table' }
            ].map(t => (
              <button
                key={t.id}
                disabled={state.status === 'processing'}
                onClick={() => setMode(t.id)}
                title={t.label}
                className={`flex items-center gap-3 p-2 rounded-lg transition-all group ${
                  mode === t.id 
                    ? 'bg-slate-900 text-white shadow-sm' 
                    : 'bg-white text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                } ${isSidebarCollapsed ? 'justify-center w-8 h-8' : 'w-full'}`}
              >
                <t.icon className="w-4 h-4 shrink-0" />
                {!isSidebarCollapsed && <span className="text-xs font-bold">{t.label}</span>}
              </button>
            ))}
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar">
            {!isSidebarCollapsed && patterns.length > 0 && (
              <div className="p-4 space-y-2">
                <div className="flex justify-between items-center mb-2">
                  <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">Queue</h2>
                  <span className="bg-slate-100 text-[9px] font-bold px-1.5 py-0.5 rounded">{patterns.length}</span>
                </div>
                {patterns.map(p => (
                  <div key={p.id} className="group flex items-center justify-between p-2 bg-white border border-slate-100 rounded-lg hover:border-red-200 text-xs">
                    <span className="font-bold truncate max-w-[120px]">{p.type}</span>
                    <button onClick={() => removePattern(p.id)} className="text-slate-300 hover:text-red-500">
                      <TrashIcon className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {isSidebarCollapsed && patterns.length > 0 && (
               <div className="flex flex-col items-center gap-2 mt-2">
                 {patterns.map(p => (
                   <div key={p.id} className="w-1.5 h-1.5 rounded-full bg-slate-300"></div>
                 ))}
               </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-2 border-t border-slate-100 bg-slate-50/50 flex flex-col gap-2">
             {state.status === 'completed' ? (
                <button
                  onClick={handleDownload}
                  title="Download"
                  className={`bg-emerald-600 text-white rounded-lg flex items-center justify-center shadow-lg hover:bg-emerald-700 transition-all ${
                    isSidebarCollapsed ? 'w-8 h-8 p-0' : 'w-full py-3 gap-2 text-xs font-bold'
                  }`}
                >
                  <DownloadIcon className="w-4 h-4" />
                  {!isSidebarCollapsed && "DOWNLOAD"}
                </button>
             ) : (
                <button
                  disabled={patterns.length === 0 || state.status === 'processing' || !file}
                  onClick={handleProcess}
                  title="Apply to All"
                  className={`rounded-lg flex items-center justify-center transition-all ${
                    patterns.length === 0 || state.status === 'processing' || !file
                      ? 'bg-slate-200 text-slate-400'
                      : 'bg-slate-900 text-white hover:bg-black shadow-lg'
                  } ${isSidebarCollapsed ? 'w-8 h-8 p-0' : 'w-full py-3 gap-2 text-xs font-bold'}`}
                >
                   {state.status === 'processing' ? <LoadingIcon className="w-4 h-4" /> : <CheckIcon className="w-4 h-4" />}
                   {!isSidebarCollapsed && "APPLY"}
                </button>
             )}
          </div>
        </aside>

        {/* Main Workspace - Full Width & Centered */}
        <section className="flex-1 bg-[#f8fafc] overflow-hidden relative flex flex-col items-center justify-center w-full">
          {!file ? (
            <div className="text-center p-8 animate-in fade-in zoom-in duration-500">
              <div className="w-20 h-20 bg-white rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-xl shadow-slate-200 border border-slate-100">
                <FileIcon className="w-10 h-10 text-slate-300" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Import Source PDF</h3>
              <p className="text-sm text-slate-400 max-w-xs mx-auto">Upload to begin content removal.</p>
              <label className="mt-6 inline-block cursor-pointer bg-slate-900 text-white px-6 py-3 rounded-xl text-xs font-bold hover:bg-black transition-all shadow-lg active:scale-95">
                Browse Files
                <input type="file" className="hidden" accept=".pdf" onChange={handleFileChange} />
              </label>
            </div>
          ) : (
            <div className="relative w-full h-full overflow-auto p-4 custom-scrollbar flex flex-col items-center">
              {/* PDF Wrapper - margin-auto ensures centering in scroll container */}
              <div className="relative shadow-2xl rounded-sm shrink-0 my-auto">
                <canvas ref={canvasRef} className="block rounded-sm bg-white" style={{ maxWidth: 'none' }} />
                
                {/* Detection Overlay */}
                <div 
                  ref={overlayRef}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  className={`absolute inset-0 z-10 ${state.status !== 'idle' ? 'cursor-wait pointer-events-none' : 'cursor-crosshair'}`}
                  style={{ width: canvasDimensions.width, height: canvasDimensions.height }}
                >
                  {patterns.map(p => (
                    <div 
                      key={p.id}
                      className="absolute bg-red-600/10 border border-red-600/60 rounded-sm"
                      style={{ 
                        left: p.rect?.x, 
                        top: p.rect?.y, 
                        width: p.rect?.width, 
                        height: p.rect?.height 
                      }}
                    />
                  ))}
                  {currentRect && (
                    <div 
                      className="absolute bg-slate-900/10 border border-slate-900 border-dashed rounded-sm"
                      style={{ 
                        left: currentRect.x, 
                        top: currentRect.y, 
                        width: currentRect.width, 
                        height: currentRect.height 
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Status Overlay */}
          {state.error && (
             <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-red-600 text-white px-4 py-2 rounded-full text-xs font-bold shadow-xl animate-in slide-in-from-bottom-5 z-20">
               {state.error}
               <button onClick={() => setState(s => ({...s, error: null}))} className="ml-3 opacity-75 hover:opacity-100">✕</button>
             </div>
          )}
          {state.status === 'processing' && (
             <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-4 py-2 rounded-full text-xs font-bold shadow-xl flex items-center gap-2 animate-in slide-in-from-top-5 z-20">
               <LoadingIcon className="w-3 h-3" />
               {statusMessage}
             </div>
          )}
        </section>
      </main>

      <SettingsModal 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)} 
        apiKey={apiKey} 
        onSave={handleSaveKey} 
      />
    </div>
  );
};

export default App;
