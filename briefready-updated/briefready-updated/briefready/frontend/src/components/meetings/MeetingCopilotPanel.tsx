import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Edit3,
  FileText,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useBriefStore } from '../../hooks/briefContext';
import {
  analyzeMeetingCopilotApi,
  getMeetingCopilotApi,
  reviewMeetingSuggestionApi,
} from '../../services/api';
import type { MeetingSuggestionItem, MeetingTranscriptItem } from '../../types/brief';

interface MeetingCopilotPanelProps {
  briefId: string;
  meetingId: string;
}

const CLASS_BADGE: Record<string, { label: string; tone: 'success' | 'dark' | 'warning' | 'neutral' }> = {
  agreed: { label: 'Agreed', tone: 'success' },
  discussed: { label: 'Discussed', tone: 'dark' },
  suggested: { label: 'Suggested', tone: 'warning' },
  mentioned: { label: 'Mentioned', tone: 'neutral' },
  unclear: { label: 'Unclear', tone: 'warning' },
};

export function MeetingCopilotPanel({ briefId, meetingId }: MeetingCopilotPanelProps) {
  const { refreshBriefs, showToast } = useBriefStore();
  const [transcript, setTranscript] = useState<MeetingTranscriptItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);

  const [consentObtained, setConsentObtained] = useState(false);
  const [sourceType, setSourceType] = useState<
    'uploaded_transcript' | 'imported_transcript' | 'whisper_audio' | 'gemini_audio'
  >('uploaded_transcript');
  const [transcriptInput, setTranscriptInput] = useState('');
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioMimeType, setAudioMimeType] = useState<string | undefined>(undefined);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const loadCopilot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getMeetingCopilotApi(briefId, meetingId);
      setTranscript(res);
    } catch {
      setTranscript(null);
    } finally {
      setLoading(false);
    }
  }, [briefId, meetingId]);

  useEffect(() => {
    void loadCopilot();
  }, [loadCopilot]);

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (file.type.startsWith('text/') || file.name.endsWith('.txt') || file.name.endsWith('.vtt')) {
      const reader = new FileReader();
      reader.onload = () => {
        setTranscriptInput(String(reader.result || ''));
        setAudioBase64(null);
        setSourceType('uploaded_transcript');
      };
      reader.readAsText(file);
    } else if (file.type.startsWith('audio/')) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const b64 = result.includes(',') ? result.split(',')[1] : result;
        setAudioBase64(b64);
        setAudioMimeType(file.type);
        setSourceType('gemini_audio');
      };
      reader.readAsDataURL(file);
    } else {
      showToast('Upload a .txt/.vtt transcript or authorized audio file.', 'warning');
    }
  };

  const handleAnalyze = async () => {
    if (!consentObtained) {
      showToast('Confirm participant consent before processing meeting content.', 'warning');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await analyzeMeetingCopilotApi(briefId, meetingId, {
        consentObtained: true,
        sourceType,
        transcriptText: transcriptInput.trim() || undefined,
        audioBase64: audioBase64 || undefined,
        mimeType: audioMimeType,
        mode: 'auto',
      });
      setTranscript(res);
      setAudioBase64(null);
      showToast(`Meeting Copilot extracted ${res.suggestions.length} reviewable insight(s).`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Meeting Copilot analysis failed.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleReview = async (
    sug: MeetingSuggestionItem,
    action: 'approve' | 'reject' | 'edit_and_approve'
  ) => {
    try {
      const updated = await reviewMeetingSuggestionApi(briefId, meetingId, sug.id, {
        action,
        editedDetail: action === 'edit_and_approve' ? editDraft : undefined,
      });
      setTranscript((prev) =>
        prev
          ? {
              ...prev,
              suggestions: prev.suggestions.map((s) => (s.id === updated.id ? updated : s)),
            }
          : prev
      );
      setEditingId(null);
      if (action !== 'reject') {
        await refreshBriefs();
      }
      showToast(
        action === 'reject'
          ? 'Suggestion dismissed.'
          : 'Approved suggestion added to Evidence Ledger / Scope proposals.',
        action === 'reject' ? 'info' : 'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to review suggestion.', 'error');
    }
  };

  return (
    <div className="mt-3 pt-3 border-t border-[#e6e9f7] space-y-4">
      <div className="rounded-xl bg-[#f7f8fd] border border-[#dde2f5] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[13.5px] font-semibold text-[#171b3c] flex items-center gap-1.5">
            <MessageSquare className="h-4 w-4 text-[#7769d8]" />
            Live Meeting Copilot (Authorized Transcript Analysis)
          </h4>
          <Badge tone="neutral">Google Meet does not record automatically</Badge>
        </div>

        <label className="flex items-start gap-2 text-[12px] text-[#3c4568] cursor-pointer">
          <input
            type="checkbox"
            checked={consentObtained}
            onChange={(e) => setConsentObtained(e.target.checked)}
            className="mt-0.5 rounded border-[#c7cde8]"
          />
          <span>
            <ShieldCheck className="h-3.5 w-3.5 inline mr-1 text-[#2c7a4b]" />
            I confirm all meeting participants explicitly consented to uploading or transcribing this discussion. Raw audio bytes are discarded immediately after transcription.
          </span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <select
            value={sourceType}
            onChange={(e) =>
              setSourceType(
                e.target.value as
                  | 'uploaded_transcript'
                  | 'imported_transcript'
                  | 'whisper_audio'
                  | 'gemini_audio'
              )
            }
            className="px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white text-[12.5px] text-[#171b3c]"
          >
            <option value="uploaded_transcript">Authorized Transcript Upload / Paste</option>
            <option value="imported_transcript">Google Workspace / External Transcript Import</option>
            <option value="gemini_audio">Authorized Audio Upload (Gemini Transcription)</option>
            <option value="whisper_audio">Authorized Audio Upload (Whisper API)</option>
          </select>

          <label className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-[#c7cde8] bg-white text-[12px] text-[#5148a9] cursor-pointer hover:bg-[#f9f9ff]">
            <FileText className="h-3.5 w-3.5" />
            <span>{audioBase64 ? 'Audio attached (ready)' : 'Upload .txt / .vtt / audio file'}</span>
            <input
              type="file"
              accept=".txt,.vtt,text/plain,audio/*"
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
              className="hidden"
            />
          </label>
        </div>

        <textarea
          rows={3}
          placeholder='Paste timestamped transcript (e.g. "[12:40] Client: We only need Android for now.")'
          value={transcriptInput}
          onChange={(e) => setTranscriptInput(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white text-[12.5px] text-[#171b3c]"
        />

        <div className="flex justify-end">
          <Button
            size="sm"
            variant="lime"
            disabled={analyzing}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={() => void handleAnalyze()}
          >
            {analyzing ? 'Analyzing Transcript...' : 'Analyze with Meeting Copilot'}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-[12px] text-[#66708f]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading saved transcript insights...
        </div>
      ) : transcript ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-white/85 border border-[#e6e9f7] p-3.5 space-y-1.5">
            <p className="text-[12.5px] font-semibold text-[#171b3c]">Meeting Summary</p>
            <p className="text-[12.5px] text-[#4c5577]">{transcript.summary}</p>
            <div className="flex flex-wrap gap-3 text-[11.5px] text-[#66708f] pt-1">
              <span>
                <strong>Questions Answered:</strong> {transcript.clarifiedQuestionIds.length}
              </span>
              <span>
                <strong>Still Open:</strong> {transcript.unresolvedQuestionIds.length}
              </span>
              <span>
                <strong>Action Items:</strong> {transcript.actionItems.length}
              </span>
            </div>
          </div>

          {transcript.suggestions.map((sg) => {
            const cls = CLASS_BADGE[sg.classification] ?? CLASS_BADGE.discussed;
            return (
              <div
                key={sg.id}
                className="rounded-xl bg-white/85 border border-[#e6e9f7] p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-[#26264f] text-white text-[11px] font-mono">
                      @{sg.timestampLabel}
                    </span>
                    <Badge tone={cls.tone}>{cls.label}</Badge>
                    {sg.linkedRequirementCode && (
                      <span className="px-2 py-0.5 rounded-md bg-[#eef0fc] text-[#5148a9] text-[11px] font-semibold">
                        {sg.linkedRequirementCode}
                      </span>
                    )}
                    <Badge
                      tone={
                        sg.reviewStatus === 'approved'
                          ? 'success'
                          : sg.reviewStatus === 'rejected'
                            ? 'neutral'
                            : 'warning'
                      }
                    >
                      {sg.reviewStatus.toUpperCase()}
                    </Badge>
                  </div>

                  {sg.reviewStatus === 'pending' && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingId(sg.id);
                          setEditDraft(sg.detail);
                        }}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleReview(sg, 'reject')}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => void handleReview(sg, 'approve')}
                      >
                        <Check className="h-3.5 w-3.5 mr-1" /> Approve
                      </Button>
                    </div>
                  )}
                </div>

                <p className="text-[13px] font-semibold text-[#171b3c]">{sg.title}</p>
                {editingId === sg.id ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#cfd6f0] text-[12.5px]"
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void handleReview(sg, 'edit_and_approve')}
                    >
                      Save &amp; Approve
                    </Button>
                  </div>
                ) : (
                  <p className="text-[12.5px] text-[#3c4568]">
                    {sg.editedDetail || sg.detail}
                  </p>
                )}

                {sg.transcriptQuote && (
                  <p className="text-[11.5px] text-[#66708f] italic">
                    {sg.speaker ? `${sg.speaker}: ` : ''}“{sg.transcriptQuote}”
                  </p>
                )}
              </div>
            );
          })}

          {transcript.actionItems.length > 0 && (
            <div className="rounded-xl bg-[#edf8f1]/75 border border-[#b7e2c7] p-3 text-[12px] text-[#1f5e39] space-y-1">
              <p className="font-semibold flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Action Items
              </p>
              <ul className="list-disc pl-5 space-y-0.5">
                {transcript.actionItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
