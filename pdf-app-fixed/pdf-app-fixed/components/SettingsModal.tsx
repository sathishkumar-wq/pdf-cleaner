
import React, { useState, useEffect } from 'react';
import { GoogleGenAI } from "@google/genai";
import { CheckIcon, LoadingIcon, AlertIcon } from './Icons';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: string;
  onSave: (key: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, apiKey, onSave }) => {
  const [key, setKey] = useState(apiKey);
  const [status, setStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setKey(apiKey);
  }, [apiKey]);

  const handleTest = async () => {
    if (!key) {
      setStatus('error');
      setMessage('Please enter an API key first.');
      return;
    }

    setStatus('testing');
    setMessage('Verifying key...');

    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const model = ai.getGenerativeModel({ model: "gemini-3-flash-preview" });
      const result = await model.generateContent("Hello");
      const response = await result.response;
      const text = response.text();
      
      if (text) {
        setStatus('success');
        setMessage('Connection successful!');
        onSave(key);
        setTimeout(() => {
            onClose();
            setStatus('idle');
            setMessage('');
        }, 1500);
      } else {
        throw new Error('No response from API');
      }
    } catch (error: any) {
      setStatus('error');
      setMessage(error.message || 'Failed to connect to Gemini API');
    }
  };

  const handleSave = () => {
    onSave(key);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 m-4 animate-in zoom-in-95 duration-200">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-slate-900">API Settings</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Gemini API Key</label>
            <input
              type="password"
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setStatus('idle');
                setMessage('');
              }}
              placeholder="Enter your Gemini API key"
              className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none transition-all font-mono text-sm"
            />
            <p className="mt-2 text-xs text-slate-500">
              Your API key is stored locally in your browser and never sent to our servers.
            </p>
          </div>

          {status !== 'idle' && (
            <div className={`p-3 rounded-lg text-xs font-medium flex items-center gap-2 ${
              status === 'testing' ? 'bg-blue-50 text-blue-700' :
              status === 'success' ? 'bg-green-50 text-green-700' :
              'bg-red-50 text-red-700'
            }`}>
              {status === 'testing' && <LoadingIcon className="w-4 h-4" />}
              {status === 'success' && <CheckIcon className="w-4 h-4" />}
              {status === 'error' && <AlertIcon className="w-4 h-4" />}
              {message}
            </div>
          )}

          <div className="flex gap-3 mt-6 pt-4 border-t border-slate-100">
            <button
              onClick={handleTest}
              disabled={status === 'testing' || !key}
              className="flex-1 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-bold hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Test Connection
            </button>
            <button
              onClick={handleSave}
              className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-black transition-colors shadow-lg active:scale-95"
            >
              Save Key
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
