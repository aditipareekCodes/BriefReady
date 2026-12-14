
{/(youtu\.be|youtube\.com)/i.test(DEMO_VIDEO.url) ? (
  <div className="aspect-video w-full bg-black">
    <iframe
      src="https://www.youtube.com/embed/pmLdO1dK_KI?autoplay=1"
      title={t('dashboard.demoTitle')}
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowFullScreen
      className="h-full w-full"
    />
  </div>
) : (
