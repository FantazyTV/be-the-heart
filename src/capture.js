// ?manual: nothing moves by itself. A script steps the lesson frame by frame, so a test or a video
// render gets exactly the same pictures every time, however slow the computer is.

// Moves every CSS animation and transition by dt too. Without this they would run on the real clock.
export function createStyleClock() {
  const held = new WeakSet();
  return {
    advance(dt) {
      for (const animation of document.getAnimations()) {
        if (!held.has(animation)) continue;
        const end = animation.effect.getComputedTiming().endTime;
        const next = animation.currentTime + dt * 1000;
        if (next >= end) animation.finish();
        else animation.currentTime = next;
      }
    },
    // Anything that started during this frame waits at its first moment until the next one.
    hold() {
      for (const animation of document.getAnimations()) {
        if (held.has(animation)) continue;
        animation.pause();
        animation.currentTime = 0;
        held.add(animation);
      }
    },
  };
}
