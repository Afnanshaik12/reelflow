import React, { createContext, useContext } from 'react';
import { useVideoFeed, type VideoFeedState } from '../hooks/useVideoFeed';

const VideoFeedContext = createContext<VideoFeedState | null>(null);

export function VideoFeedProvider({ children }: { children: React.ReactNode }) {
  const feed = useVideoFeed();
  return (
    <VideoFeedContext.Provider value={feed}>{children}</VideoFeedContext.Provider>
  );
}

export function useVideoFeedContext(): VideoFeedState {
  const ctx = useContext(VideoFeedContext);
  if (!ctx) {
    throw new Error('useVideoFeedContext must be used inside VideoFeedProvider');
  }
  return ctx;
}
