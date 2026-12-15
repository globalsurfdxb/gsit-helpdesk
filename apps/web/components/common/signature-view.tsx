import type { SignatureDoc, SignatureInline, SignatureSize } from '@helpdesk/api';
import { cn } from '@helpdesk/ui';
import type { CSSProperties } from 'react';
import { fileUrl } from '@/lib/api';

/** Font sizes for the signature's Small / Large text (Normal follows the message) */
export const SIGNATURE_SIZE_PX: Record<Exclude<SignatureSize, 'md'>, number> = { sm: 12, lg: 16 };

function Inline({ node }: { node: SignatureInline }) {
  if (node.type === 'image') {
    if (!node.url) return null;
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served by the API, not by Next
      <img src={fileUrl(node.url)} alt={node.alt} width={node.width} className="inline-block h-auto max-w-full align-middle" />
    );
  }
  const style: CSSProperties = {
    fontWeight: node.bold ? 700 : undefined,
    fontStyle: node.italic ? 'italic' : undefined,
    textDecoration: node.underline ? 'underline' : undefined,
    color: node.color,
    fontSize: node.size && node.size !== 'md' ? SIGNATURE_SIZE_PX[node.size] : undefined,
  };
  if (node.href) {
    return (
      <a href={node.href} target="_blank" rel="noopener noreferrer" style={style} className={cn('hover:underline', !node.color && 'text-primary')}>
        {node.text}
      </a>
    );
  }
  return <span style={style}>{node.text}</span>;
}

/** A formatted email signature, as the client sees it. Rendered from data, never from HTML. */
export function SignatureView({ doc, className, tone = 'light' }: { doc: SignatureDoc; className?: string; tone?: 'light' | 'dark' }) {
  return (
    <div className={cn('text-[13.5px] leading-relaxed break-words', tone === 'dark' ? 'text-[#e8eaed]' : 'text-ink', className)}>
      {doc.lines.map((line, i) => (
        <div key={i} style={line.align && line.align !== 'left' ? { textAlign: line.align } : undefined}>
          {line.children.length ? line.children.map((node, j) => <Inline key={j} node={node} />) : <br />}
        </div>
      ))}
    </div>
  );
}
