import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

interface SvgLayerStudioProps {
  activeInvoiceEmblemSvg: string | null;
  authToken: string;
  onApplyEmblemToInvoice: (svg: string | null) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const DEFAULT_EDITABLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">
  <g id="layer-bg" data-layer="Obsidian Shield Base">
    <rect width="320" height="320" rx="28" fill="#09070F" />
    <polygon points="160,24 278,74 264,218 160,296 56,218 42,74" fill="#140F24" stroke="#3B2A66" stroke-width="5" />
  </g>
  <g id="layer-runes" data-layer="Enchanting Rune Ring">
    <circle cx="160" cy="152" r="88" fill="none" stroke="#A855F7" stroke-width="3" stroke-dasharray="10 8" />
    <circle cx="160" cy="152" r="74" fill="none" stroke="#A855F7" stroke-width="1.5" opacity="0.55" />
  </g>
  <g id="layer-crown" data-layer="Royal Gold Crown">
    <polygon points="98,176 112,110 140,140 160,96 180,140 208,110 222,176" fill="#F5B942" stroke="#FCD34D" stroke-width="3" />
    <rect x="98" y="176" width="124" height="20" rx="4" fill="#D99B26" />
    <circle cx="160" cy="186" r="6" fill="#A855F7" />
  </g>
  <g id="layer-text" data-layer="Shop Typography">
    <text x="160" y="238" text-anchor="middle" fill="#F4F1FA" font-family="monospace" font-size="20" font-weight="700">PANDA / RAVEN</text>
    <text x="160" y="262" text-anchor="middle" fill="#F5B942" font-family="monospace" font-size="13" font-weight="600">VERIFIED SHOP SEAL</text>
  </g>
</svg>`;

interface ParsedLayer {
  index: number;
  id: string;
  label: string;
  visible: boolean;
}

interface ParsedTextNode {
  index: number;
  text: string;
}

function parseSvgStructure(svgMarkup: string): {
  layers: ParsedLayer[];
  texts: ParsedTextNode[];
} {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return { layers: [], texts: [] };

    const gNodes = Array.from(svgEl.children).filter(
      (el) => el.tagName.toLowerCase() === 'g',
    );
    const layers: ParsedLayer[] = gNodes.map((g, index) => ({
      index,
      id: g.getAttribute('id') || `layer-${index + 1}`,
      label: g.getAttribute('data-layer') || g.getAttribute('id') || `Layer ${index + 1}`,
      visible: g.getAttribute('display') !== 'none',
    }));

    const textNodes = Array.from(svgEl.querySelectorAll('text'));
    const texts: ParsedTextNode[] = textNodes.map((t, index) => ({
      index,
      text: t.textContent || '',
    }));

    return { layers, texts };
  } catch {
    return { layers: [], texts: [] };
  }
}

function mutateSvg(svgMarkup: string, mutator: (svgEl: SVGSVGElement) => void): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) return svgMarkup;
  mutator(svgEl as unknown as SVGSVGElement);
  return new XMLSerializer().serializeToString(svgEl);
}

export function SvgLayerStudio({
  activeInvoiceEmblemSvg,
  authToken,
  onApplyEmblemToInvoice,
  onNotify,
}: SvgLayerStudioProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>(
    activeInvoiceEmblemSvg || DEFAULT_EDITABLE_SVG,
  );
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<'emblem' | 'banner'>('emblem');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sanitizedSvg = useMemo(
    () => DOMPurify.sanitize(svgMarkup, { USE_PROFILES: { svg: true } }),
    [svgMarkup],
  );

  const { layers, texts } = useMemo(() => parseSvgStructure(sanitizedSvg), [sanitizedSvg]);

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/svg-layers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ prompt, style }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate layered SVG.');
      const clean = DOMPurify.sanitize(data.svg, { USE_PROFILES: { svg: true } });
      setSvgMarkup(clean);
      onNotify('Editable layered SVG generated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SVG generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const toggleLayerVisibility = (layerIndex: number) => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svgEl) => {
        const groups = Array.from(svgEl.children).filter(
          (el) => el.tagName.toLowerCase() === 'g',
        );
        const target = groups[layerIndex];
        if (!target) return;
        if (target.getAttribute('display') === 'none') {
          target.removeAttribute('display');
        } else {
          target.setAttribute('display', 'none');
        }
      }),
    );
  };

  const moveLayer = (layerIndex: number, direction: -1 | 1) => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svgEl) => {
        const groups = Array.from(svgEl.children).filter(
          (el) => el.tagName.toLowerCase() === 'g',
        );
        const targetIdx = layerIndex + direction;
        if (targetIdx < 0 || targetIdx >= groups.length) return;
        const current = groups[layerIndex];
        const sibling = groups[targetIdx];
        if (direction === -1) {
          svgEl.insertBefore(current, sibling);
        } else {
          svgEl.insertBefore(sibling, current);
        }
      }),
    );
  };

  const recolorLayer = (layerIndex: number, color: string) => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svgEl) => {
        const groups = Array.from(svgEl.children).filter(
          (el) => el.tagName.toLowerCase() === 'g',
        );
        const target = groups[layerIndex];
        if (!target) return;
        const shapes = target.querySelectorAll('path, rect, circle, polygon, polyline, line, ellipse, text');
        shapes.forEach((shape) => {
          const fill = shape.getAttribute('fill');
          const stroke = shape.getAttribute('stroke');
          if (fill && fill !== 'none') {
            shape.setAttribute('fill', color);
          } else if (stroke && stroke !== 'none') {
            shape.setAttribute('stroke', color);
          }
        });
      }),
    );
  };

  const updateTextNode = (textIndex: number, newValue: string) => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svgEl) => {
        const textNodes = Array.from(svgEl.querySelectorAll('text'));
        const node = textNodes[textIndex];
        if (node) {
          node.textContent = newValue;
        }
      }),
    );
  };

  const handleExportSvg = () => {
    const blob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `panda-ravens-shop-${style}.svg`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('Exported editable SVG file.');
  };

  return (
    <div className="space-y-6">
      {/* Generator Bar */}
      <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-pixel text-base tracking-wide text-[#F4F1FA]">
              Editable Layered SVG Studio
            </h2>
            <p className="mt-1 text-xs text-[#9E94B8]">
              Generate and customize layered shop crests, invoice stamps, or Discord banners. Toggle layers, edit copy live, recolor accents, and export .svg.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#09070F] p-1">
            <button
              type="button"
              onClick={() => setStyle('emblem')}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                style === 'emblem' ? 'bg-[#A855F7] text-white' : 'text-[#9E94B8] hover:text-white'
              }`}
            >
              Square Seal (1:1)
            </button>
            <button
              type="button"
              onClick={() => setStyle('banner')}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                style === 'banner' ? 'bg-[#A855F7] text-white' : 'text-[#9E94B8] hover:text-white'
              }`}
            >
              Discord Banner
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleGenerate();
            }}
            placeholder="e.g. Royal End-crystal crown emblem with raven wings and '50/50 VERIFIED' text"
            className="min-h-[42px] flex-1 rounded-lg border border-[#2B2145] bg-[#09070F] px-3.5 py-2 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || !prompt.trim()}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generating ? 'Generating...' : 'Generate Layered SVG'}
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}
      </section>

      {/* Live Canvas + Layer / Text Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Canvas Preview */}
        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2B2145] pb-4">
            <span className="text-sm font-semibold text-[#F4F1FA]">Live Vector Preview</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyEmblemToInvoice(sanitizedSvg);
                  onNotify('Applied custom SVG seal to Invoice Preview.');
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#F5B942] px-3 py-1.5 text-xs font-bold text-[#09070F] hover:bg-[#FCD34D]"
              >
                <Check className="h-3.5 w-3.5" />
                Use as Invoice Seal
              </button>
              {activeInvoiceEmblemSvg && (
                <button
                  type="button"
                  onClick={() => {
                    onApplyEmblemToInvoice(null);
                    onNotify('Restored default Panda/Raven crest on invoices.');
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-1.5 text-xs font-medium text-[#9E94B8] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Default Crest
                </button>
              )}
              <button
                type="button"
                onClick={handleExportSvg}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2B2145] bg-[#1A142B] px-3 py-1.5 text-xs font-medium text-[#F4F1FA] hover:border-[#A855F7]"
              >
                <Download className="h-3.5 w-3.5 text-[#C084FC]" />
                Export .svg
              </button>
            </div>
          </div>

          <div className="mt-5 flex min-h-[320px] items-center justify-center rounded-lg border border-[#2B2145] bg-[#09070F] p-6">
            <div
              className="flex w-full max-w-[520px] items-center justify-center [&>svg]:max-h-[340px] [&>svg]:w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
            />
          </div>
        </div>

        {/* Layers & Live Text Inspector */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#C084FC]" />
              <h3 className="text-sm font-semibold text-[#F4F1FA]">
                SVG Layers ({layers.length})
              </h3>
            </div>

            {layers.length === 0 ? (
              <p className="mt-3 text-xs text-[#9E94B8]">
                No top-level &lt;g&gt; layers detected in this SVG.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {layers.map((layer, idx) => (
                  <li
                    key={`${layer.id}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleLayerVisibility(idx)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#9E94B8] hover:bg-[#1A142B] hover:text-white"
                        aria-label={`Toggle ${layer.label}`}
                      >
                        {layer.visible ? (
                          <Eye className="h-4 w-4 text-[#C084FC]" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-[#685E82]" />
                        )}
                      </button>
                      <span
                        className={`truncate text-xs font-medium ${
                          layer.visible ? 'text-[#F4F1FA]' : 'text-[#685E82] line-through'
                        }`}
                      >
                        {layer.label}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <input
                        type="color"
                        aria-label={`Recolor ${layer.label}`}
                        defaultValue="#A855F7"
                        onChange={(e) => recolorLayer(idx, e.target.value)}
                        className="h-7 w-7 cursor-pointer rounded border border-[#2B2145] bg-transparent p-0.5"
                      />
                      <button
                        type="button"
                        onClick={() => moveLayer(idx, -1)}
                        disabled={idx === 0}
                        className="flex h-7 w-7 items-center justify-center rounded text-[#9E94B8] hover:bg-[#1A142B] hover:text-white disabled:opacity-30"
                        aria-label="Move layer down"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLayer(idx, 1)}
                        disabled={idx === layers.length - 1}
                        className="flex h-7 w-7 items-center justify-center rounded text-[#9E94B8] hover:bg-[#1A142B] hover:text-white disabled:opacity-30"
                        aria-label="Move layer up"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
            <h3 className="text-sm font-semibold text-[#F4F1FA]">
              Editable Text Nodes ({texts.length})
            </h3>
            {texts.length === 0 ? (
              <p className="mt-3 text-xs text-[#9E94B8]">
                No &lt;text&gt; elements found in the current SVG.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {texts.map((t) => (
                  <input
                    key={t.index}
                    type="text"
                    value={t.text}
                    onChange={(e) => updateTextNode(t.index, e.target.value)}
                    className="w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3 py-2 font-mono text-xs text-[#F4F1FA] focus:border-[#A855F7] focus:outline-none"
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
