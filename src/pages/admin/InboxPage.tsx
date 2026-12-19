import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { ArrowLeft, CheckCheck, Download, File as FileIcon, Inbox, Loader2, LogOut, MapPin, Mic, Paperclip, Plus, RefreshCw, Reply, Search, Send, Square, UserRound, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useStore } from '@/store/useStore';
import { adminInboxService as service, type Attachment, type Conversation, type Message, type Template } from '@/services/adminInboxService';
import { toast } from 'sonner';
import logo from '@/images/logo.jpg';
import './inbox.css';

const errorText = (error: any) => error.response?.data?.message || 'Unable to complete the request. Please retry.';
const attachmentErrorText = (error?: string) => error?.split(' Diagnostic: ')[0];
const filenameKind = (file: File) => file.type === 'image/webp' ? 'sticker' : file.type.startsWith('image/') ? 'image'
  : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'document';
const stamp = (value: string) => new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
type DraftAttachment = { key: string; file?: File; attachment?: Attachment; progress: number; error?: string; caption?: string };

function AttachmentView({ attachment: initialAttachment, refresh }: { attachment: Attachment; refresh: () => void }) {
  const [attachment, setAttachment] = useState(initialAttachment);
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => setAttachment(initialAttachment), [initialAttachment]);
  useEffect(() => {
    if (!['pending', 'quarantined', 'processing'].includes(attachment.status)) return;
    let active = true;
    const timer = window.setInterval(async () => { try {
      const item = await service.attachment(attachment.id); if (active) setAttachment(item);
    } catch { /* Keep a transient status request failure separate from the saved message. */ } }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [attachment.id, attachment.status]);
  const open = async () => {
    setBusy(true);
    try {
      const result = await service.accessAttachment(attachment.id);
      if (attachment.kind === 'document') {
        const anchor = document.createElement('a'); anchor.href = result.url; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; anchor.click();
      } else setUrl(result.url);
    } catch (error) { toast.error(errorText(error)); }
    finally { setBusy(false); }
  };
  return <div className="wa-attachment">
    <div className="wa-file-label"><FileIcon size={16} /><span>{attachment.filename}</span></div>
    <small>{attachment.kind}{attachment.byteSize ? ` - ${(attachment.byteSize / 1024).toFixed(0)} KB` : ''} - {attachment.status}</small>
    {attachment.error && <p className="wa-error">{attachmentErrorText(attachment.error)}</p>}
    {attachment.status === 'ready' && <Button size="sm" variant="outline" disabled={busy} onClick={open} title="Open attachment">
      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Open attachment</Button>}
    {attachment.status === 'failed' && <Button size="sm" variant="outline" onClick={async () => {
      try { await service.retryAttachment(attachment.id); setAttachment(await service.attachment(attachment.id)); refresh(); } catch (error) { toast.error(errorText(error)); }
    }}><RefreshCw className="mr-2 h-4 w-4" />Retry processing</Button>}
    {url && attachment.kind === 'audio' && <audio controls src={url} onError={() => setUrl('')} />}
    {url && attachment.kind === 'video' && <video controls preload="metadata" src={url} onError={() => setUrl('')} />}
    <Dialog open={Boolean(url && ['image', 'sticker'].includes(attachment.kind))} onOpenChange={open => { if (!open) setUrl(''); }}>
      <DialogContent className="max-w-3xl"><DialogHeader><DialogTitle className="break-all">{attachment.filename}</DialogTitle><DialogDescription>Private attachment</DialogDescription></DialogHeader>
        <img className="max-h-[70dvh] w-full object-contain" src={url || undefined} alt={attachment.filename} onError={() => { setUrl(''); toast.error('Preview expired or unavailable. Open the attachment again.'); }} />
      </DialogContent>
    </Dialog>
  </div>;
}

function StructuredMessage({ message }: { message: Message }) {
  const data = message.payload;
  if (message.status === 'expired') return <p className="wa-muted">Message removed by retention policy</p>;
  if (message.kind === 'location') {
    const location = data.location;
    return location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)
      ? <a className="wa-location" href={`https://www.google.com/maps?q=${encodeURIComponent(`${location.latitude},${location.longitude}`)}`} target="_blank" rel="noreferrer"><MapPin size={18} />{location.name || location.address || `${location.latitude}, ${location.longitude}`}</a>
      : <p>Location unavailable</p>;
  }
  if (message.kind === 'contacts') return <>{(data.contacts || []).map((contact: any, index: number) => <div className="wa-contact" key={index}>
    <strong><UserRound size={15} /> {contact.name?.formatted_name || 'Contact'}</strong>
    {(contact.phones || []).map((phone: any, i: number) => <p key={`p${i}`}>{phone.phone || phone.wa_id}</p>)}
    {(contact.emails || []).map((email: any, i: number) => <p key={`e${i}`}>{email.email}</p>)}
    {(contact.addresses || []).map((address: any, i: number) => <p key={`a${i}`}>{[address.street, address.city, address.state, address.country].filter(Boolean).join(', ')}</p>)}
    {contact.org?.company && <p>{contact.org.company}</p>}
    {contact.birthday && <p>{contact.birthday}</p>}{(contact.urls || []).map((url: any, i: number) => <p key={`u${i}`}>{url.url}</p>)}
  </div>)}</>;
  return <>{message.text && <p className="wa-message-text">{message.text}</p>}
    {message.kind === 'template' && <div className="wa-template-tag">Template: {data.template?.name || message.text}</div>}
    {!message.text && !message.attachments?.length && <p className="wa-muted">{message.kind} message</p>}</>;
}

function Composer({ conversation, replyTo, clearReply, sent, storageConfigured }: {
  conversation: Conversation; replyTo: Message | null; clearReply: () => void; sent: () => void; storageConfigured: boolean;
}) {
  const [mode, setMode] = useState(conversation.windowOpen ? 'text' : 'template');
  const [text, setText] = useState(''), [files, setFiles] = useState<DraftAttachment[]>([]), [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]), [templateKey, setTemplateKey] = useState(''), [templateError, setTemplateError] = useState('');
  const [values, setValues] = useState<Record<string, string>>({}), [latitude, setLatitude] = useState(''), [longitude, setLongitude] = useState('');
  const [contactName, setContactName] = useState(''), [contactPhone, setContactPhone] = useState('');
  const [recording, setRecording] = useState(false), [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null), stream = useRef<MediaStream | null>(null), recordingTimer = useRef<number>();
  const controller = useRef(new AbortController()), mounted = useRef(true), requestIds = useRef(new Map<string, string>()), scrollInput = useRef<HTMLInputElement>(null);
  const selectedTemplate = templates.find(item => `${item.name}:${item.language}` === templateKey);
  const ready = files.length > 0 && files.every(file => file.attachment?.status === 'ready');
  const windowOpen = Boolean(conversation.lastInboundAt && Date.now() - new Date(conversation.lastInboundAt).getTime() < 86400000);
  const locked = conversation.status !== 'open' || (!windowOpen && mode !== 'template');

  const loadTemplates = useCallback(async () => {
    setTemplateError('');
    try { const result = await service.templates(); if (mounted.current) setTemplates(result.items); }
    catch (error) { if (mounted.current) setTemplateError(errorText(error)); }
  }, []);
  useEffect(() => { if (mode === 'template') loadTemplates(); }, [mode, loadTemplates]);
  useEffect(() => () => {
    mounted.current = false; controller.current.abort(); window.clearInterval(recordingTimer.current);
    if (recorder.current?.state === 'recording') recorder.current.stop(); stream.current?.getTracks().forEach(track => track.stop());
  }, []);
  useEffect(() => {
    const pending = files.filter(file => file.attachment && ['pending', 'quarantined', 'processing'].includes(file.attachment.status));
    if (!pending.length) return;
    const timer = window.setInterval(async () => {
      for (const file of pending) {
        try { const attachment = await service.attachment(file.attachment!.id);
          if (mounted.current) setFiles(items => items.map(item => item.key === file.key ? { ...item, attachment } : item));
        } catch { /* The next poll retries transient status failures. */ }
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [files]);

  const upload = async (file: File, isRecording = false) => {
    const key = crypto.randomUUID();
    setFiles(items => [...items, { key, file, progress: 0 }]);
    try {
      const attachment = await service.upload(conversation.id, file, isRecording ? 'audio' : filenameKind(file), isRecording,
        progress => { if (mounted.current) setFiles(items => items.map(item => item.key === key ? { ...item, progress } : item)); }, controller.current.signal);
      if (mounted.current) setFiles(items => items.map(item => item.key === key ? { key, attachment, progress: 100 } : item));
    } catch (error) { if (mounted.current) setFiles(items => items.map(item => item.key === key ? { ...item, error: errorText(error) } : item)); }
  };
  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Microphone recording is not available in this browser. Upload an audio file instead.');
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      const instance = new MediaRecorder(media, mimeType ? { mimeType } : undefined), chunks: Blob[] = [];
      recorder.current = instance;
      instance.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      instance.onstop = () => {
        window.clearInterval(recordingTimer.current); media.getTracks().forEach(track => track.stop());
        if (!mounted.current) return;
        setRecording(false);
        const type = instance.mimeType || 'audio/webm';
        upload(new File(chunks, 'voice-recording', { type }), true);
      };
      instance.onerror = () => { media.getTracks().forEach(track => track.stop()); window.clearInterval(recordingTimer.current); setRecording(false); toast.error('Recording failed'); };
      instance.start(1000); setRecording(true); setSeconds(0);
      const started = Date.now(); recordingTimer.current = window.setInterval(() => {
        setSeconds(Math.floor((Date.now() - started) / 1000)); if (Date.now() - started >= 300000 && instance.state === 'recording') instance.stop();
      }, 1000);
    } catch (error: any) { toast.error(error.message || 'Microphone permission was denied'); }
  };
  const send = async () => {
    if (locked || recording || busy) return;
    setFeedback(null);
    setBusy(true);
    try {
      const common = replyTo ? { replyToId: replyTo.id } : {};
      const submit = async (payload: any) => {
        const key = JSON.stringify(payload); if (!requestIds.current.has(key)) requestIds.current.set(key, crypto.randomUUID());
        await service.send(conversation.id, { ...payload, requestId: requestIds.current.get(key) });
        requestIds.current.delete(key);
      };
      if (mode === 'template') {
        if (!selectedTemplate) throw new Error('Select an approved template');
        const hasMedia = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(selectedTemplate.headerFormat || '');
        if (hasMedia && (files.length !== 1 || !ready)) throw new Error('Choose one validated attachment for the template header');
        if (!hasMedia && files.length) throw new Error('Remove attachments; this template has no media header');
        await submit({ ...common, kind: 'template', ...(hasMedia ? { attachmentId: files[0].attachment!.id } : {}), template: {
          name: selectedTemplate.name, language: selectedTemplate.language,
          bodyValues: selectedTemplate.bodyVariables.map(name => values[`body:${name}`] || ''),
          headerValues: selectedTemplate.headerVariables.map(name => values[`header:${name}`] || ''),
          buttonValues: Object.fromEntries(selectedTemplate.buttons.map(button => [String(button.index), values[`button:${button.index}`] || ''])),
        } });
        setFiles([]); setValues({});
      } else if (mode === 'location') {
        await submit({ ...common, kind: 'location', location: { latitude: Number(latitude), longitude: Number(longitude), ...(text.trim() ? { name: text.trim() } : {}) } });
        setLatitude(''); setLongitude(''); setText('');
      } else if (mode === 'contacts') {
        await submit({ ...common, kind: 'contacts', contacts: [{ name: { formatted_name: contactName, first_name: contactName.split(' ')[0] }, phones: [{ phone: contactPhone, type: 'CELL' }] }] });
        setContactName(''); setContactPhone('');
      } else {
        if (files.length && !ready) throw new Error('Wait for attachment validation or remove failed attachments');
        if (!text.trim() && !files.length) return;
        if (text.trim()) { await submit({ ...common, kind: 'text', text: text.trim() }); setText(''); }
        for (const file of files) {
          await submit({ ...common, kind: file.attachment!.kind, attachmentId: file.attachment!.id, ...(file.caption?.trim() ? { text: file.caption.trim() } : {}) });
          setFiles(items => items.filter(item => item.key !== file.key));
        }
      }
      clearReply(); sent(); setFeedback({ message: 'Message queued', error: false });
    } catch (error: any) { setFeedback({ message: error.response ? errorText(error) : error.message || 'Unable to queue message', error: true }); }
    finally { setBusy(false); }
  };

  return <form className="wa-composer" onSubmit={event => { event.preventDefault(); send(); }}>
    {replyTo && <div className="wa-quoted"><span>Replying to: {replyTo.text || replyTo.kind}</span><Button type="button" variant="ghost" size="icon" title="Cancel reply" aria-label="Cancel reply" onClick={clearReply}><X size={16} /></Button></div>}
    <div className="wa-composer-tools"><select aria-label="Message type" value={mode} disabled={busy || recording} onChange={event => setMode(event.target.value)}>
      <option value="text">Message</option><option value="template">Approved template</option><option value="location">Location</option><option value="contacts">Contact</option>
    </select><span className="wa-window">{windowOpen ? 'Reply window open' : 'Template required'}</span></div>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'wa-error' : 'wa-muted'}>{feedback.message}</p>}
    {conversation.status === 'resolved' && <p className="wa-muted">Conversation resolved</p>}
    {!storageConfigured && <p className="wa-error">Cloudinary attachment storage is not configured.</p>}
    {mode === 'template' && <div className="wa-template-form">
      <div className="wa-composer-tools"><select aria-label="Approved template" value={templateKey} onChange={event => { setTemplateKey(event.target.value); setValues({}); }} disabled={busy} required>
        <option value="">Select template</option>{templates.map(template => <option key={`${template.name}:${template.language}`} value={`${template.name}:${template.language}`} disabled={!template.supported}>{template.name} ({template.language}){!template.supported ? ' - unsupported layout' : ''}</option>)}
      </select><Button type="button" size="icon" variant="ghost" title="Refresh templates" aria-label="Refresh templates" onClick={loadTemplates}><RefreshCw size={16} /></Button></div>
      {templateError && <p role="alert" className="wa-error">{templateError}</p>}
      {selectedTemplate && <>
        <p className="wa-template-body">{selectedTemplate.body}</p>
        {selectedTemplate.headerFormat && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(selectedTemplate.headerFormat) && <p className="wa-muted">Header attachment: {selectedTemplate.headerFormat.toLowerCase()}</p>}
        {[...selectedTemplate.headerVariables.map(name => ({ key: `header:${name}`, label: `Header ${name}` })),
          ...selectedTemplate.bodyVariables.map(name => ({ key: `body:${name}`, label: `Variable ${name}` })),
          ...selectedTemplate.buttons.map(button => ({ key: `button:${button.index}`, label: `${button.text} URL suffix` }))].map(field => <label key={field.key}>{field.label}<input required maxLength={1024} value={values[field.key] || ''} onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))} /></label>)}
      </>}
    </div>}
    {mode === 'location' && <div className="wa-fields"><label>Latitude<input required type="number" step="any" min="-90" max="90" value={latitude} onChange={event => setLatitude(event.target.value)} /></label><label>Longitude<input required type="number" step="any" min="-180" max="180" value={longitude} onChange={event => setLongitude(event.target.value)} /></label></div>}
    {mode === 'contacts' && <div className="wa-fields"><label>Contact name<input required maxLength={200} value={contactName} onChange={event => setContactName(event.target.value)} /></label><label>Phone<input required type="tel" value={contactPhone} onChange={event => setContactPhone(event.target.value)} /></label></div>}
    {['text', 'location'].includes(mode) && <textarea aria-label="Message" placeholder={mode === 'location' ? 'Location name (optional)' : 'Message'} value={text} maxLength={4096} onChange={event => setText(event.target.value)} disabled={busy || locked} rows={2} />}
    {files.length > 0 && <div className="wa-draft-files">{files.map(file => <div key={file.key}>
      <div className="wa-file-label"><Paperclip size={14} /><span>{file.attachment?.filename || file.file?.name}</span><Button type="button" size="icon" variant="ghost" title="Remove attachment" aria-label={`Remove ${file.attachment?.filename || file.file?.name}`} disabled={busy} onClick={() => setFiles(items => items.filter(item => item.key !== file.key))}><X size={14} /></Button></div>
      <small>{file.error || attachmentErrorText(file.attachment?.error) || file.attachment?.status || `Uploading ${file.progress}%`}</small>
      {mode === 'text' && ['image', 'video', 'document'].includes(file.attachment?.kind || (file.file ? filenameKind(file.file) : '')) && <input aria-label={`Caption for ${file.attachment?.filename || file.file?.name}`} placeholder="Caption (optional)" maxLength={1024} value={file.caption || ''} onChange={event => setFiles(items => items.map(item => item.key === file.key ? { ...item, caption: event.target.value } : item))} />}
      {file.attachment?.status === 'failed' && <Button type="button" size="sm" variant="outline" onClick={async () => { try { await service.retryAttachment(file.attachment!.id); const attachment = await service.attachment(file.attachment!.id); setFiles(items => items.map(item => item.key === file.key ? { ...item, attachment } : item)); } catch (error) { toast.error(errorText(error)); } }}><RefreshCw size={14} />Retry</Button>}
    </div>)}</div>}
    <div className="wa-composer-actions">
      <input ref={scrollInput} className="wa-hidden" type="file" multiple={mode !== 'template'} aria-label="Attach files" onChange={event => { Array.from(event.target.files || []).slice(0, Math.max(0, 10 - files.length)).forEach(file => upload(file)); event.target.value = ''; }} />
      <Button type="button" size="icon" variant="ghost" title="Attach files" aria-label="Attach files" disabled={busy || locked || !storageConfigured || recording || !['text', 'template'].includes(mode)} onClick={() => scrollInput.current?.click()}><Paperclip size={19} /></Button>
      {recording ? <><Button type="button" size="icon" variant="destructive" title="Stop recording" aria-label="Stop recording" onClick={() => recorder.current?.stop()}><Square size={17} /></Button><span className="wa-recording">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span></>
        : <Button type="button" size="icon" variant="ghost" title="Record voice note" aria-label="Record voice note" disabled={busy || locked || !storageConfigured || mode !== 'text'} onClick={startRecording}><Mic size={19} /></Button>}
      <Button className="wa-send" type="submit" disabled={busy || locked || recording || (files.length > 0 && !ready)}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send</Button>
    </div>
  </form>;
}

export default function InboxPage() {
  const { user, logout } = useStore();
  const [allowed, setAllowed] = useState<boolean | null>(null), [accessError, setAccessError] = useState(''), [storageConfigured, setStorageConfigured] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]), [selectedId, setSelectedId] = useState<number | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null), [messages, setMessages] = useState<Message[]>([]), [replyTo, setReplyTo] = useState<Message | null>(null);
  const [query, setQuery] = useState(''), [search, setSearch] = useState(''), [status, setStatus] = useState('open'), [page, setPage] = useState(1), [hasMore, setHasMore] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [loading, setLoading] = useState(false), [error, setError] = useState(''), [historyError, setHistoryError] = useState(''), [older, setOlder] = useState(false);
  const [admins, setAdmins] = useState<{ id: number; firstName: string; lastName: string }[]>([]), [revision, setRevision] = useState(0), [mutating, setMutating] = useState(false);
  const [newOpen, setNewOpen] = useState(false), [phone, setPhone] = useState(''), [customerName, setCustomerName] = useState(''), [consent, setConsent] = useState(false);
  const selectedRef = useRef<number | null>(null), historyRef = useRef<HTMLDivElement>(null), stickToBottom = useRef(true), loadedOlder = useRef(false), newestLoaded = useRef(0);
  useEffect(() => { const timer = window.setTimeout(() => { setSearch(query); setPage(1); }, 300); return () => window.clearTimeout(timer); }, [query]);
  useEffect(() => { let active = true;
    service.access().then(result => { if (active) { setAllowed(true); setStorageConfigured(result.storageConfigured); } })
      .catch(err => { if (active) { setAllowed(false); setAccessError(errorText(err)); } });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (allowed) service.admins().then(result => setAdmins(result.items)).catch(() => toast.error('Unable to load admin assignments')); }, [allowed]);
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController(); let inFlight = false, failures = 0, retryAt = 0; setLoading(true);
    const load = async () => { if (inFlight || Date.now() < retryAt) return; inFlight = true;
      try { const result = await service.list({ q: search, status, page, assignedToId: assignee || undefined }, controller.signal);
      if (!controller.signal.aborted) { failures = 0; retryAt = 0; setConversations(result.items); setHasMore(result.hasMore); setError(''); }
    } catch (err: any) { if (!controller.signal.aborted) {
      if (err.response?.status === 403) { setAllowed(false); setAccessError(errorText(err)); setConversations([]); setMessages([]); setConversation(null); }
      else {
        failures++;
        retryAt = Date.now() + Math.min(300000, 10000 * 2 ** Math.min(failures, 5));
        setError(errorText(err));
      }
    } }
    finally { inFlight = false; if (!controller.signal.aborted) setLoading(false); } };
    load(); const timer = window.setInterval(load, 10000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [allowed, search, status, assignee, page, revision]);
  useEffect(() => {
    if (selectedRef.current !== selectedId) {
      setMessages([]); setConversation(null); setReplyTo(null); setHistoryError(''); setOlder(false); stickToBottom.current = true; loadedOlder.current = false; newestLoaded.current = 0;
    }
    selectedRef.current = selectedId;
    if (!allowed || !selectedId) return;
    const controller = new AbortController(); let inFlight = false;
    const load = async () => {
      if (inFlight) return; inFlight = true;
      try {
        if (newestLoaded.current) {
          for (let batch = 0; batch < 10; batch++) {
            const incoming = await service.history(selectedId, { after: newestLoaded.current }, controller.signal);
            if (controller.signal.aborted) return;
            setConversation(incoming.conversation);
            setMessages(current => { const merged = new Map(current.map(item => [item.id, item])); incoming.items.forEach((item: Message) => merged.set(item.id, item)); return [...merged.values()].sort((a, b) => a.id - b.id); });
            if (incoming.items.length) newestLoaded.current = incoming.items[incoming.items.length - 1].id;
            if (!incoming.hasMore) break;
            if (batch === 9) return;
          }
        }
        const result = await service.history(selectedId, undefined, controller.signal);
        if (controller.signal.aborted) return;
        setConversation(result.conversation); if (!loadedOlder.current) setOlder(result.hasMore); setHistoryError('');
        setMessages(current => { const merged = new Map(current.map(item => [item.id, item])); result.items.forEach((item: Message) => merged.set(item.id, item)); return [...merged.values()].sort((a, b) => a.id - b.id); });
        if (result.items.length) newestLoaded.current = Math.max(newestLoaded.current, result.items[result.items.length - 1].id);
        if (document.visibilityState === 'visible' && stickToBottom.current && result.items.length) await service.read(selectedId, result.items[result.items.length - 1].id);
      } catch (err: any) { if (!controller.signal.aborted) {
        if (err.response?.status === 403) { setAllowed(false); setAccessError(errorText(err)); setConversations([]); setMessages([]); setConversation(null); }
        else setHistoryError(errorText(err));
      } }
      finally { inFlight = false; }
    };
    load(); const timer = window.setInterval(load, 5000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [allowed, selectedId, revision]);
  useEffect(() => { if (stickToBottom.current && historyRef.current) historyRef.current.scrollTop = historyRef.current.scrollHeight; }, [messages]);
  const refresh = () => setRevision(value => value + 1);
  const changeConversation = async (data: object) => {
    if (!conversation) return; setMutating(true);
    try { await service.update(conversation.id, { version: conversation.version, ...data }); refresh(); }
    catch (err) { toast.error(errorText(err)); refresh(); } finally { setMutating(false); }
  };
  if (allowed === null) return <main className="wa-access" role="status">Loading admin inbox...</main>;
  if (!allowed) return <main className="wa-access"><h1>Admin inbox unavailable</h1><p role="alert">{accessError}</p><Button onClick={() => window.location.reload()}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button></main>;
  return <div className={`wa-app ${selectedId ? 'wa-has-selection' : ''}`}>
    <header className="wa-topbar"><img src={logo} alt="Health and Lifestyle Serenity" /><h1>WhatsApp Inbox</h1><span>{user?.name}</span>
      <Link to="/admin/growth" title="Growth overview" aria-label="Growth overview"><BarChart3 size={19} /></Link>
      <Button size="icon" variant="ghost" title="Sign out" aria-label="Sign out" onClick={logout}><LogOut size={19} /></Button></header>
    <div className="wa-workspace">
      <aside className="wa-sidebar"><div className="wa-sidebar-head"><h2>Conversations</h2><Button size="icon" variant="ghost" title="New conversation" aria-label="New conversation" onClick={() => setNewOpen(true)}><Plus size={19} /></Button>
        <Button size="icon" variant="ghost" title="Refresh inbox" aria-label="Refresh inbox" onClick={refresh}><RefreshCw size={17} /></Button></div>
        <label className="wa-search"><Search size={16} /><input aria-label="Search conversations" value={query} placeholder="Search name or number" onChange={event => setQuery(event.target.value)} /></label>
        <select className="wa-status-filter" aria-label="Conversation status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All conversations</option></select>
        <select className="wa-status-filter" aria-label="Filter by assigned admin" value={assignee} onChange={event => { setAssignee(event.target.value); setPage(1); }}>
          <option value="">All assignments</option><option value="unassigned">Unassigned</option><option value={String(user?.id)}>Assigned to me</option>
          {admins.filter(admin => admin.id !== Number(user?.id)).map(admin => <option value={admin.id} key={admin.id}>{admin.firstName} {admin.lastName}</option>)}
        </select>
        <div className="wa-conversation-list">{loading && !conversations.length && <p role="status">Loading...</p>}{error && <p role="alert" className="wa-error">{error}</p>}
          {!loading && !error && !conversations.length && <p className="wa-empty">No conversations</p>}
          {conversations.map(item => <button key={item.id} className={`wa-conversation ${selectedId === item.id ? 'is-selected' : ''}`} onClick={() => setSelectedId(item.id)}>
            <div><strong>{item.customerName || item.waId}</strong><time>{new Date(item.lastMessageAt).toLocaleDateString()}</time></div>
            <p>{item.messages?.[0]?.text || item.messages?.[0]?.kind || item.waId}</p>
            <div><small>{item.assignedTo ? `${item.assignedTo.firstName} ${item.assignedTo.lastName}` : 'Unassigned'}</small>{Boolean(item.unreadCount) && <span className="wa-unread">{item.unreadCount}</span>}</div>
          </button>)}
        </div><div className="wa-pagination"><Button variant="ghost" size="sm" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Previous</Button><span>{page}</span><Button variant="ghost" size="sm" disabled={!hasMore || loading} onClick={() => setPage(value => value + 1)}>Next</Button></div>
      </aside>
      <section className="wa-thread">
        {!selectedId ? <div className="wa-empty-thread"><Inbox size={40} /><h2>WhatsApp Inbox</h2><p>No conversation selected</p></div> : <>
          <header className="wa-thread-header"><Button className="wa-mobile-back" variant="ghost" size="icon" title="Back to conversations" aria-label="Back to conversations" onClick={() => setSelectedId(null)}><ArrowLeft size={20} /></Button>
            <div className="wa-thread-identity"><h2>{conversation?.customerName || conversation?.waId || 'Loading conversation...'}</h2><p>{conversation?.waId}{conversation?.user ? ` - ${conversation.user.role}` : ''}</p></div>
            {conversation && <div className="wa-thread-controls"><select aria-label="Assigned admin" value={conversation.assignedToId || ''} disabled={mutating} onChange={event => changeConversation({ assignedToId: event.target.value ? Number(event.target.value) : null })}>
              <option value="">Unassigned</option>{admins.map(admin => <option value={admin.id} key={admin.id}>{admin.firstName} {admin.lastName}</option>)}
            </select><Button size="sm" variant="outline" disabled={mutating} onClick={() => changeConversation({ status: conversation.status === 'resolved' ? 'open' : 'resolved' })}><CheckCheck className="mr-2 h-4 w-4" />{conversation.status === 'resolved' ? 'Reopen' : 'Resolve'}</Button>
              <Button size="icon" variant="ghost" title="Refresh conversation" aria-label="Refresh conversation" onClick={refresh}><RefreshCw size={17} /></Button></div>}
          </header>
          <div className="wa-messages" ref={historyRef} onScroll={() => { if (historyRef.current) stickToBottom.current = historyRef.current.scrollHeight - historyRef.current.scrollTop - historyRef.current.clientHeight < 100; }}>
            {historyError && <p role="alert" className="wa-error">{historyError}<Button size="sm" variant="ghost" onClick={refresh}>Retry</Button></p>}
            {older && messages.length > 0 && <Button className="wa-older" size="sm" variant="outline" onClick={async () => {
              const id = selectedId; try { const result = await service.history(id, { before: messages[0].id });
                if (selectedRef.current !== id) return;
                loadedOlder.current = true; stickToBottom.current = false; setMessages(current => { const merged = new Map(current.map(item => [item.id, item])); result.items.forEach((item: Message) => merged.set(item.id, item)); return [...merged.values()].sort((a, b) => a.id - b.id); }); setOlder(result.hasMore);
              } catch (err) { toast.error(errorText(err)); }
            }}>Load older messages</Button>}
            {!messages.length && !historyError && <p className="wa-empty">{conversation ? 'No messages yet' : 'Loading...'}</p>}
            {messages.map(message => <article key={message.id} className={`wa-message ${message.direction === 'outbound' ? 'wa-outbound' : 'wa-inbound'}`}>
              <div className="wa-message-heading"><small>{message.source === 'automation' ? 'HLS automated notification' : message.direction === 'outbound' ? `${message.sender?.firstName || 'Admin'} ${message.sender?.lastName || ''}` : conversation?.customerName || 'Customer'}</small>
                {message.providerMessageId && message.status !== 'expired' && <Button size="icon" variant="ghost" title="Reply to message" aria-label={`Reply to message ${message.id}`} onClick={() => setReplyTo(message)}><Reply size={14} /></Button>}</div>
              {message.replyToProviderId && <div className="wa-reply-context">Reply to {messages.find(item => item.providerMessageId === message.replyToProviderId)?.text || 'earlier message'}</div>}
              <StructuredMessage message={message} />{message.attachments?.map(attachment => <AttachmentView key={attachment.id} attachment={attachment} refresh={refresh} />)}
              <div className="wa-message-footer"><time>{stamp(message.occurredAt)}</time><span>{message.delivery?.status || message.status}</span></div>
              {(message.error || message.delivery?.errorMessage) && <p className="wa-error">{message.error || message.delivery?.errorMessage}</p>}
              {['failed', 'uncertain'].includes(message.status) && !message.providerMessageId && <Button size="sm" variant="outline" onClick={async () => {
                if (message.status === 'uncertain' && !window.confirm('This message may already have been sent. Check delivery before continuing. Retrying could send a duplicate. Continue?')) return;
                try { await service.retryMessage(message.id, message.status === 'uncertain'); refresh(); } catch (err) { toast.error(errorText(err)); }
              }}><RefreshCw className="mr-2 h-4 w-4" />Retry send</Button>}
            </article>)}
          </div>
          {conversation && <Composer key={conversation.id} conversation={conversation} replyTo={replyTo} clearReply={() => setReplyTo(null)} sent={refresh} storageConfigured={storageConfigured} />}
        </>}
      </section>
    </div>
    <Dialog open={newOpen} onOpenChange={setNewOpen}><DialogContent><DialogHeader><DialogTitle>New conversation</DialogTitle><DialogDescription>Customer contact</DialogDescription></DialogHeader>
      <form className="wa-new-contact" onSubmit={async event => {
        event.preventDefault(); setMutating(true);
        try { const result = await service.create({ phone, ...(customerName.trim() ? { customerName: customerName.trim() } : {}), consentConfirmed: consent });
          setSelectedId(result.conversation.id); setNewOpen(false); setPhone(''); setCustomerName(''); setConsent(false); setStatus('all'); refresh();
        } catch (err) { toast.error(errorText(err)); } finally { setMutating(false); }
      }}><label>Name<input value={customerName} maxLength={191} onChange={event => setCustomerName(event.target.value)} /></label><label>WhatsApp number<input type="tel" required placeholder="+234..." value={phone} onChange={event => setPhone(event.target.value)} /></label>
        <label className="wa-consent"><input type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} />This customer has agreed to receive WhatsApp messages from HLS.</label>
        <Button disabled={mutating || !consent}><Plus className="mr-2 h-4 w-4" />Open conversation</Button></form>
    </DialogContent></Dialog>
  </div>;
}
