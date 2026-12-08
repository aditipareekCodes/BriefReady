import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Briefcase,
  CheckCircle2,
  Compass,
  Globe,
  Loader2,
  Mail,
  Phone,
  Plus,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { AppShellOutletContext } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../hooks/authContext';
import { useBriefStore } from '../hooks/briefContext';

function getInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'FL'
  );
}

export function MyProfilePage() {
  const { startProductTour } = useOutletContext<AppShellOutletContext>();
  const { freelancer, profile, updateProfile } = useAuth();
  const { showToast } = useBriefStore();

  const [fullName, setFullName] = useState(profile?.fullName ?? freelancer?.fullName ?? '');
  const [photoUrl, setPhotoUrl] = useState(profile?.photoUrl ?? '');
  const [professionalTitle, setProfessionalTitle] = useState(profile?.professionalTitle ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [skills, setSkills] = useState<string[]>(profile?.skills ?? []);
  const [skillInput, setSkillInput] = useState('');
  const [studioName, setStudioName] = useState(profile?.studioName ?? '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile?.portfolioUrl ?? '');
  const [contactInfo, setContactInfo] = useState(profile?.contactInfo ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setPhotoUrl(profile.photoUrl ?? '');
      setProfessionalTitle(profile.professionalTitle);
      setBio(profile.bio);
      setSkills(profile.skills);
      setStudioName(profile.studioName);
      setPortfolioUrl(profile.portfolioUrl ?? '');
      setContactInfo(profile.contactInfo ?? '');
    }
  }, [profile]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setError('Profile photo must be smaller than 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoUrl(reader.result);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddSkill = () => {
    const clean = skillInput.trim();
    if (!clean) return;
    if (!skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkills((prev) => [...prev, clean].slice(0, 20));
    }
    setSkillInput('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    setIsSaving(true);
    try {
      await updateProfile({
        fullName: fullName.trim(),
        photoUrl: photoUrl.trim() || null,
        professionalTitle: professionalTitle.trim(),
        bio: bio.trim(),
        skills,
        studioName: studioName.trim(),
        portfolioUrl: portfolioUrl.trim() || null,
        contactInfo: contactInfo.trim() || null,
        preferredAnalysisMode: profile?.preferredAnalysisMode ?? 'auto',
        strictEvidenceCheck: profile?.strictEvidenceCheck ?? true,
      });
      showToast('Freelancer profile saved.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setIsSaving(false);
    }
  };

  const initials = getInitials(fullName || freelancer?.fullName || '');

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold text-[#171b3c]">My Profile</h1>
          <p className="text-[13.5px] text-[#66708f] mt-1">
            Manage your freelancer profile, studio details, and public portfolio links.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Compass className="h-4 w-4 text-[#7769d8]" />}
          onClick={startProductTour}
        >
          Replay Product Tour
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Live Identity Card */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center gap-3.5">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={fullName}
                className="h-16 w-16 rounded-2xl object-cover border border-[#d6dbf3]"
              />
            ) : (
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-[#26264f] to-[#5148a9] text-white text-[18px] font-semibold flex items-center justify-center shrink-0 shadow-[0_8px_20px_rgba(81,72,169,0.22)]">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[16px] font-semibold text-[#171b3c] truncate">
                {fullName || 'Your Name'}
              </div>
              <div className="text-[13px] text-[#66708f] truncate">
                {professionalTitle || 'Freelancer / Product Builder'}
              </div>
              {studioName && (
                <div className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#5148a9]">
                  <Briefcase className="h-3 w-3" />
                  <span className="truncate">{studioName}</span>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[#e6e9f7] text-[12.5px] text-[#414b70]">
            <div className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 text-[#7769d8] shrink-0" />
              <span className="truncate">{freelancer?.email}</span>
            </div>
            {portfolioUrl && (
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-[#7769d8] shrink-0" />
                <a
                  href={portfolioUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-[#5148a9] underline underline-offset-2"
                >
                  {portfolioUrl}
                </a>
              </div>
            )}
            {contactInfo && (
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#7769d8] shrink-0" />
                <span className="truncate">{contactInfo}</span>
              </div>
            )}
          </div>

          {bio && (
            <p className="text-[12.5px] leading-relaxed text-[#414b70] pt-3 border-t border-[#e6e9f7]">
              {bio}
            </p>
          )}

          {skills.length > 0 && (
            <div className="pt-3 border-t border-[#e6e9f7] flex flex-wrap gap-1.5">
              {skills.map((skill) => (
                <Badge key={skill} tone="neutral">
                  {skill}
                </Badge>
              ))}
            </div>
          )}
        </Card>

        {/* Editable Form */}
        <Card padding="lg" className="lg:col-span-2">
          <form onSubmit={handleSave} className="space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-[#e6e9f7]">
              <User className="h-4 w-4 text-[#7769d8]" />
              <h2 className="text-[15px] font-semibold text-[#171b3c]">Profile Information</h2>
            </div>

            {error && (
              <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 text-[13px] text-[#A83834]">
                {error}
              </div>
            )}

            {/* Photo Upload / URL */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex items-center gap-2">
                <label className="br-glass-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/75 hover:bg-white border border-[#d6dbf3] text-[12.5px] font-medium text-[#171b3c] cursor-pointer shadow-[0_2px_8px_rgba(76,91,150,0.05)]">
                  <Upload className="h-3.5 w-3.5 text-[#7769d8]" />
                  <span>Upload photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[12.5px] text-[#A83834] hover:bg-[#FBEEED] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
              <input
                type="url"
                value={photoUrl.startsWith('data:') ? '' : photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="Or paste an image URL (https://...)"
                className="flex-1 h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-name" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Full name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  required
                />
              </div>

              <div>
                <label htmlFor="prof-email" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Email address
                </label>
                <input
                  id="prof-email"
                  type="email"
                  value={freelancer?.email ?? ''}
                  disabled
                  className="w-full h-9 px-3 rounded-xl bg-[#eef1ff]/80 border border-[#d6dbf3] text-[13px] text-[#66708f] cursor-not-allowed"
                />
              </div>

              <div>
                <label htmlFor="prof-title" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Professional title
                </label>
                <input
                  id="prof-title"
                  type="text"
                  value={professionalTitle}
                  onChange={(e) => setProfessionalTitle(e.target.value)}
                  placeholder="e.g., Full-Stack Product Engineer"
                  className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                />
              </div>

              <div>
                <label htmlFor="prof-studio" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Studio / Agency name
                </label>
                <input
                  id="prof-studio"
                  type="text"
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  placeholder="e.g., Northstar Digital Studio"
                  className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                />
              </div>

              <div>
                <label htmlFor="prof-portfolio" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Website or portfolio URL
                </label>
                <input
                  id="prof-portfolio"
                  type="url"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="https://yourstudio.com"
                  className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                />
              </div>

              <div>
                <label htmlFor="prof-contact" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Contact information
                </label>
                <input
                  id="prof-contact"
                  type="text"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="Phone, timezone, or Slack/Cal handle"
                  className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="prof-bio" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                Freelancer bio
              </label>
              <textarea
                id="prof-bio"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Briefly describe your domain expertise, delivery style, and project specialties..."
                className="w-full p-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              />
            </div>

            {/* Skills Tag Manager */}
            <div>
              <label htmlFor="prof-skill" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                Skills
              </label>
              <div className="flex gap-2">
                <input
                  id="prof-skill"
                  type="text"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSkill();
                    }
                  }}
                  placeholder="Add a skill (e.g., React, FastAPI, Stripe Billing) and press Enter"
                  className="flex-1 h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={handleAddSkill}
                >
                  Add
                </Button>
              </div>
              {skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#eef1ff] border border-[#d6dbf3] text-[12px] font-medium text-[#171b3c]"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                        className="text-[#66708f] hover:text-[#A83834] cursor-pointer"
                        aria-label={`Remove ${skill}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <Button
                type="submit"
                variant="lime"
                disabled={isSaving}
                leftIcon={
                  isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )
                }
              >
                {isSaving ? 'Saving profile...' : 'Save profile'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
