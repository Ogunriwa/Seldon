import { useCallback, useEffect, useRef, useState } from 'react';

const OLLAMA_UNREACHABLE = 'Cannot connect to Ollama on 127.0.0.1:11434 — is Ollama running?';

/**
 * Installed Ollama models, the selected one, and whether it can see images.
 * Shared by every message composer (Home, project Threads, chat page).
 *
 * - GET /api/models on mount; `fetchModels` re-runs it (the Retry button).
 * - While Ollama is unreachable the selection is cleared, so nothing can be
 *   sent, but the last choice is remembered: when Ollama comes back, that
 *   model is picked again if it is still installed (otherwise the first one).
 *   On the chat page `initialModel` is the conversation's model.
 * - GET /api/capabilities whenever the selection changes, for `visionSupported`.
 */
export function useOllamaModels(initialModel = '') {
  const [models, setModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModelState] = useState(initialModel);
  const [loadingModels, setLoadingModels] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [visionSupported, setVisionSupported] = useState(false);
  const preferredModel = useRef(initialModel);

  const setSelectedModel = useCallback((model: string) => {
    preferredModel.current = model;
    setSelectedModelState(model);
  }, []);

  const fetchModels = useCallback(() => {
    setLoadingModels(true);
    setModelsError(null);
    // → GET /api/models — handled by app/api/models/route.ts
    fetch('/api/models')
      .then(async (r) => {
        const data = (await r.json().catch(() => ({}))) as { models?: string[]; error?: string };
        if (!r.ok) {
          setModels([]);
          setSelectedModelState('');
          setModelsError(data.error || `Server returned status ${r.status}`);
          return;
        }
        const list = data.models ?? [];
        setModels(list);
        if (list.length === 0) {
          setSelectedModelState('');
          setModelsError('No models found. Please pull a model first.');
        } else {
          const preferred = preferredModel.current;
          setSelectedModelState(preferred && list.includes(preferred) ? preferred : list[0]);
        }
      })
      .catch(() => {
        setModels([]);
        setSelectedModelState('');
        setModelsError(OLLAMA_UNREACHABLE);
      })
      .finally(() => setLoadingModels(false));
  }, []);

  useEffect(() => {
    fetchModels();
  }, [fetchModels]);

  // → GET /api/capabilities — handled by app/api/capabilities/route.ts
  useEffect(() => {
    if (!selectedModel) {
      setVisionSupported(false);
      return;
    }
    let cancelled = false;
    fetch(`/api/capabilities?model=${encodeURIComponent(selectedModel)}`)
      .then((r) => r.json())
      .then((data: { vision?: boolean }) => {
        if (!cancelled) setVisionSupported(Boolean(data.vision));
      })
      .catch(() => {
        if (!cancelled) setVisionSupported(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedModel]);

  return { models, selectedModel, setSelectedModel, loadingModels, modelsError, fetchModels, visionSupported };
}
