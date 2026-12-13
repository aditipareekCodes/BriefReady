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
import { useI18n } from '../i18n';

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
  const { t } = useI18n();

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
      setError(t('profile.photoTooLarge'));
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
      setError(t('profile.nameTooShort'));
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
      showToast(t('profile.profileSaved'), 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('profile.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const initials = getInitials(fullName || freelancer?.fullName || '');

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold text-[#171b3c]">{t('profile.title')}</h1>
          <p className="text-[13.5px] text-[#66708f] mt-1">
            {t('profile.subtitle')}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Compass className="h-4 w-4 text-[#171b3c]" />}
          onClick={startProductTour}
        >
          {t('profile.replayTour')}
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
                className="h-16 w-16 rounded-xl object-cover border border-[#d5daf0]"
              />
            ) : (
              <div className="h-16 w-16 rounded-xl bg-[#20254b] text-white text-[18px] font-semibold flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[16px] font-semibold text-[#171b3c] truncate">
                {fullName || t('profile.yourNamePlaceholder')}
              </div>
              <div className="text-[13px] text-[#66708f] truncate">
                {professionalTitle || t('profile.defaultProfessionalTitle')}
              </div>
              {studioName && (
                <div className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#171b3c]">
                  <Briefcase className="h-3 w-3" />
                  <span className="truncate">{studioName}</span>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[#e6e9f7] text-[12.5px] text-[#303653]">
            <div className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 text-[#171b3c] shrink-0" />
              <span className="truncate">{freelancer?.email}</span>
            </div>
            {portfolioUrl && (
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-[#171b3c] shrink-0" />
                <a
                  href={portfolioUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-[#171b3c] underline underline-offset-2"
                >
                  {portfolioUrl}
                </a>
              </div>
            )}
            {contactInfo && (
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#171b3c] shrink-0" />
                <span className="truncate">{contactInfo}</span>
              </div>
            )}
          </div>

          {bio && (
            <p className="text-[12.5px] leading-relaxed text-[#303653] pt-3 border-t border-[#e6e9f7]">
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
              <User className="h-4 w-4 text-[#171b3c]" />
              <h2 className="text-[15px] font-semibold text-[#171b3c]">{t('profile.profileInformation')}</h2>
            </div>

            {error && (
              <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 text-[13px] text-[#A83834]">
                {error}
              </div>
            )}

            {/* Photo Upload / URL */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex items-center gap-2">
                <label className="br-glass-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-white border border-[#d5daf0] text-[12.5px] font-medium text-[#171b3c] cursor-pointer">
                  <Upload className="h-3.5 w-3.5 text-[#171b3c]" />
                  <span>{t('profile.uploadPhoto')}</span>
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
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-[12.5px] text-[#A83834] hover:bg-[#FBEEED] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('common.remove')}
                  </button>
                )}
              </div>
              <input
                type="url"
                value={photoUrl.startsWith('data:') ? '' : photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder={t('profile.photoUrlPlaceholder')}
                className="flex-1 h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-name" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('profile.fullName')}
                </label>
                <input
                  id="prof-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                  required
                />
              </div>

              <div>
                <label htmlFor="prof-email" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('profile.emailAddress')}
                </label>
                <input
                  id="prof-email"
                  type="email"
                  value={freelancer?.email ?? ''}
                  disabled
                  className="w-full h-9 px-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#66708f] cursor-not-allowed"
                />
              </div>

              <div>
                <label htmlFor="prof-title" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('profile.professionalTitle')}
                </label>
                <input
                  id="prof-title"
                  type="text"
                  value={professionalTitle}
                  onChange={(e) => setProfessionalTitle(e.target.value)}
                  placeholder={t('profile.professionalTitlePlaceholder')}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>

              <div>
                <label htmlFor="prof-studio" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('profile.studioName')}
                </label>
                <input
                  id="prof-studio"
                  type="text"
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  placeholder={t('profile.studioNamePlaceholder')}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>

              <div>
                <label htmlFor="prof-portfolio" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('profile.portfolioUrl')}
                </label>
                <input
                  id="prof-portfolio"
                  type="url"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="https://yourstudio.com"
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>

              <div>
                <label htmlFor="prof-contact" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('profile.contactInfo')}
                </label>
                <input
                  id="prof-contact"
                  type="text"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder={t('profile.contactInfoPlaceholder')}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="prof-bio" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                {t('profile.bio')}
              </label>
              <textarea
                id="prof-bio"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={t('profile.bioPlaceholder')}
                className="w-full p-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            </div>

            {/* Skills Tag Manager */}
            <div>
              <label htmlFor="prof-skill" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                {t('profile.skills')}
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
                  placeholder={t('profile.skillPlaceholder')}
                  className="flex-1 h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={handleAddSkill}
                >
                  {t('common.add')}
                </Button>
              </div>
              {skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[12px] font-medium text-[#171b3c]"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                        className="text-[#66708f] hover:text-[#A83834] cursor-pointer"
                        aria-label={t('profile.removeSkill', { skill })}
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
                {isSaving ? t('profile.savingProfile') : t('profile.saveProfile')}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
