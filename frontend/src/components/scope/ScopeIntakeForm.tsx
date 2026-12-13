import React, { useRef, useState } from 'react';
import { Loader2, Paperclip, Sparkles, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import { submitScopeRequestApi } from '../../services/scopeApi';
import type { BaselineRequirement, ScopeCategory, ScopePriority, ScopeRequest, ScopeSource } from '../../types/scope';
import {
  ATTACHMENT_EXTENSIONS,
  ATTACHMENT_MAX_BYTES,
  CATEGORIES,
  PRIORITIES,
  SOURCES,
  fieldClass,
  labelClass,
} from './scopeUi';

interface Props {
  briefId: string;
  baselineRequirements: BaselineRequirement[];
  onCreated: (created: ScopeRequest) => void;
  onError: (message: string) => void;
}

interface FieldErrors {
  title?: string;
  description?: string;
  attachment?: string;
}

/** Freelancer intake: every request is analysed against the approved baseline; it never becomes a requirement. */
export function ScopeIntakeForm({ briefId, baselineRequirements, onCreated, onError }: Props) {
  const { t, tx } = useI18n();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<ScopePriority>('medium');
  const [category, setCategory] = useState<ScopeCategory>('feature');
  const [source, setSource] = useState<ScopeSource>('manual');
  const [related, setRelated] = useState('');
  const [submittedBy, setSubmittedBy] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickFile = (f: File | null) => {
    if (!f) {
      setFile(null);
      setErrors((e) => ({ ...e, attachment: undefined }));
      return;
    }
    const lower = f.name.toLowerCase();
    if (!ATTACHMENT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      setErrors((e) => ({ ...e, attachment: t('scopeCreep.attachmentWrongType') }));
      setFile(null);
      return;
    }
    if (f.size > ATTACHMENT_MAX_BYTES) {
      setErrors((e) => ({ ...e, attachment: t('scopeCreep.attachmentTooLarge') }));
      setFile(null);
      return;
    }
    setErrors((e) => ({ ...e, attachment: undefined }));
    setFile(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: FieldErrors = {};
    if (title.trim().length < 2) next.title = t('scopeCreep.titleRequired');
    if (description.trim().length < 5) next.description = t('scopeCreep.textTooShort');
    setErrors((prev) => ({ ...next, attachment: prev.attachment }));
    if (next.title || next.description) return;
    setBusy(true);
    try {
      const created = await submitScopeRequestApi(briefId, {
        title: title.trim(),
        description: description.trim(),
        priority,
        category,
        source,
        relatedRequirementId: related || undefined,
        sourceRef: sourceRef.trim() || undefined,
        submittedByName: submittedBy.trim() || undefined,
        mode: 'auto',
        attachment: file,
      });
      setTitle('');
      setDescription('');
      setRelated('');
      setSourceRef('');
      setSubmittedBy('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      onCreated(created);
    } catch (err) {
      onError(err instanceof Error && err.message ? err.message : t('scopeCreep.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card padding="lg">
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <div>
          <h2 className="text-[16px] font-semibold text-[#171b3c]">{t('scopeCreep.formTitle')}</h2>
          <p className="mt-0.5 text-[13px] text-[#66708f]">{t('scopeCreep.formHint')}</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="sg-title" className={labelClass}>
              {t('scopeCreep.formTitleLabel')}
            </label>
            <input
              id="sg-title"
              maxLength={240}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('scopeCreep.formTitlePlaceholder')}
              aria-invalid={!!errors.title}
              className={fieldClass}
            />
            {errors.title && <p role="alert" className="mt-1 text-[12px] text-[#A83834]">{errors.title}</p>}
          </div>
          <div>
            <label htmlFor="sg-by" className={labelClass}>
              {t('scopeCreep.formSubmittedBy')}
            </label>
            <input
              id="sg-by"
              maxLength={200}
              value={submittedBy}
              onChange={(e) => setSubmittedBy(e.target.value)}
              placeholder={t('scopeCreep.formSubmittedByPlaceholder')}
              className={fieldClass}
            />
          </div>
        </div>
        <div>
          <label htmlFor="sg-text" className={labelClass}>
            {t('scopeCreep.formTextLabel')}
          </label>
          <textarea
            id="sg-text"
            rows={4}
            maxLength={8000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('scopeCreep.formTextPlaceholder')}
            aria-invalid={!!errors.description}
            className={fieldClass}
          />
          {errors.description && <p role="alert" className="mt-1 text-[12px] text-[#A83834]">{errors.description}</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="sg-priority" className={labelClass}>
              {t('scopeCreep.formPriority')}
            </label>
            <select id="sg-priority" value={priority} onChange={(e) => setPriority(e.target.value as ScopePriority)} className={fieldClass}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {tx(`scopeCreep.priority_${p}`, p)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sg-category" className={labelClass}>
              {t('scopeCreep.formCategory')}
            </label>
            <select id="sg-category" value={category} onChange={(e) => setCategory(e.target.value as ScopeCategory)} className={fieldClass}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {tx(`scopeCreep.category_${c}`, c)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sg-source" className={labelClass}>
              {t('scopeCreep.formSourceLabel')}
            </label>
            <select id="sg-source" value={source} onChange={(e) => setSource(e.target.value as ScopeSource)} className={fieldClass}>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {tx(`scopeCreep.source_${s}`, s)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sg-ref" className={labelClass}>
              {t('scopeCreep.formSourceRef')}
            </label>
            <input
              id="sg-ref"
              maxLength={240}
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder={t('scopeCreep.formSourceRefPlaceholder')}
              className={fieldClass}
            />
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="sg-related" className={labelClass}>
              {t('scopeCreep.formRelated')}
            </label>
            <select id="sg-related" value={related} onChange={(e) => setRelated(e.target.value)} className={fieldClass}>
              <option value="">{t('scopeCreep.formRelatedNone')}</option>
              {baselineRequirements.map((r) => (
                <option key={r.code} value={r.id ?? r.code}>
                  {r.code} · {r.title}
                </option>
              ))}
            </select>
            {baselineRequirements.length === 0 && (
              <p className="mt-1 text-[12px] text-[#66708f]">{t('scopeCreep.formRelatedEmpty')}</p>
            )}
          </div>
          <div>
            <span className={labelClass}>{t('scopeCreep.formAttachment')}</span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                id="sg-file"
                type="file"
                accept=".txt,.md,.markdown,text/plain,text/markdown"
                className="sr-only"
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
              <label
                htmlFor="sg-file"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[#d5daf0] bg-white px-3 text-[13px] font-medium text-[#171b3c] hover:bg-[#e5e9ff]"
              >
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                {t('scopeCreep.formAttachmentChoose')}
              </label>
              {file && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#eef1ff]/75 px-2 py-1 text-[12px] text-[#171b3c]">
                  {file.name}
                  <button
                    type="button"
                    onClick={() => {
                      pickFile(null);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                    aria-label={t('scopeCreep.formAttachmentRemove')}
                    className="rounded p-0.5 hover:bg-[#e6e9f7]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              )}
            </div>
            <p className="mt-1 text-[12px] text-[#66708f]">{t('scopeCreep.formAttachmentHint')}</p>
            {errors.attachment && <p role="alert" className="mt-1 text-[12px] text-[#A83834]">{errors.attachment}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant="lime"
            size="md"
            disabled={busy}
            leftIcon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          >
            {busy ? t('scopeCreep.analyzing') : t('scopeCreep.analyze')}
          </Button>
          <p className="text-[12px] text-[#66708f]">{t('scopeCreep.formNeverRequirement')}</p>
        </div>
      </form>
    </Card>
  );
}
