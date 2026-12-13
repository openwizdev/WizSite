function createVideoPlayback(selector) {
  const started = new WeakSet();
  let lastPlayed = null;
  let pageActive = true;
  let resumeCheck = null;
  const canPlay = video => pageActive && document.visibilityState !== 'hidden' && video.isConnected;
  const pauseOthers = video => {
    for (const other of document.querySelectorAll(selector)) if (other !== video && !other.paused) other.pause();
  };
  const inView = entry => entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0;
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target;
      if (!canPlay(video) || !inView(entry)) {
        observer.unobserve(video);
        video.pause();
      }
    }
  }, { threshold: [0, Number.EPSILON] }) : null;

  document.addEventListener('play', ({ target: video }) => {
    if (!video.matches?.(selector) || video.paused) return;
    if (!started.has(video) || !canPlay(video)) {
      video.pause();
      return;
    }
    pauseOthers(video);
    lastPlayed = video;
    observer?.observe(video);
  }, true);
  document.addEventListener('pause', ({ target: video }) => {
    if (video.matches?.(selector) && video.paused) observer?.unobserve(video);
  }, true);
  document.addEventListener('ended', ({ target: video }) => {
    if (video.matches?.(selector) && video.ended) observer?.unobserve(video);
  }, true);

  const cancelResume = () => {
    resumeCheck?.disconnect();
    resumeCheck = null;
  };
  const pauseAll = () => {
    cancelResume();
    for (const video of document.querySelectorAll(selector)) if (!video.paused) video.pause();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pauseAll();
  });
  window.addEventListener('pagehide', () => {
    pageActive = false;
    pauseAll();
  });
  window.addEventListener('pageshow', event => {
    pageActive = true;
    if (event.persisted) pauseAll();
  });

  if (navigator.mediaSession && observer) {
    navigator.mediaSession.setActionHandler('play', () => {
      cancelResume();
      const video = lastPlayed;
      if (!video || !video.paused || !canPlay(video)) return;
      const check = new IntersectionObserver(([entry]) => {
        check.disconnect();
        if (resumeCheck !== check) return;
        resumeCheck = null;
        if (video === lastPlayed && canPlay(video) && inView(entry)) video.play().catch(() => {});
      });
      resumeCheck = check;
      check.observe(video);
    });
  }

  return video => {
    pauseOthers(video);
    started.add(video);
    lastPlayed = video;
    return video.play();
  };
}
