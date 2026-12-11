import Markdown from 'react-markdown';
import { useRouter } from '@tanstack/react-router';

export function AssistantMarkdown({ content }: { content: string }) {
 const router = useRouter({ warn: false });
 // A link to a screen of the app («Avisos», «Chat») opens it without reloading the page.
 return <div className="message-text assistant-markdown"><Markdown skipHtml components={{ a: ({ href, children }) => href?.startsWith('/') && !href.startsWith('//')
  ? <a href={href} onClick={event => { if (!router || event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); void router.navigate({ href }); }}>{children}</a>
  : <a href={href}>{children}</a> }}>{content}</Markdown></div>;
}
