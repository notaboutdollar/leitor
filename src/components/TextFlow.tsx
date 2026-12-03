import type { FlowBlock } from '../lib/reflow.ts';

type Props = {
  page: number;
  status: 'idle' | 'loading' | 'ready' | 'error';
  hasText: boolean;
  blocks: FlowBlock[];
  onRetry?: () => void;
  onPageFallback?: () => void;
};

export function TextFlow({ page, status, hasText, blocks, onRetry, onPageFallback }: Props) {
  return (
    <div className="text-flow" lang="pt-BR">
      {status === 'error' && (
        <div className="text-empty">
          <p>Não foi possível ler o texto desta página.</p>
          {onRetry && (
            <button type="button" className="btn btn-accent" onClick={onRetry}>
              Tentar de novo
            </button>
          )}
        </div>
      )}
      {status === 'ready' && !hasText && (
        <div className="text-empty">
          <p>
            Esta página não tem texto que o Leitor de PDFs consiga extrair. Pode ser uma imagem digitalizada.
          </p>
          {onPageFallback && (
            <button type="button" className="btn btn-accent" onClick={onPageFallback}>
              Ver como página
            </button>
          )}
        </div>
      )}
      {status === 'ready' &&
        hasText &&
        blocks.map((block, index) =>
          block.type === 'heading' ? (
            <h2 key={`${page}-${index}`}>{block.text}</h2>
          ) : (
            <p key={`${page}-${index}`}>{block.text}</p>
          ),
        )}
      {(status === 'loading' || status === 'idle') && <p className="text-wait">Lendo o texto da página…</p>}
    </div>
  );
}
