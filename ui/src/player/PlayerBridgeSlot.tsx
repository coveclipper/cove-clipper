import { useEffect } from "@cove/runtime/react";
import { publish, release, type PlayerContextLike } from "./playerBridge";

/**
 * Invisible `media-player-overlay` contribution. Cove spreads the MediaPlayerExtensionContext
 * into props on every player update; we forward it to the bridge and render nothing.
 */
export function ClipperPlayerBridge(props: PlayerContextLike) {
  const { hostId, surface, currentTime, duration, playing, seek } = props;

  useEffect(() => {
    publish({ hostId, surface, currentTime, duration, playing, seek });
  }, [hostId, surface, currentTime, duration, playing, seek]);

  useEffect(() => () => release(hostId), [hostId]);

  return null;
}
