package expo.modules.reelflowsaf

import androidx.core.content.FileProvider

/**
 * Dedicated FileProvider subclass scoped strictly to `cacheDir/reelflow_share_cache/`.
 * Avoids manifest merger collisions with other Expo libraries' FileProviders.
 */
class ReelFlowShareFileProvider : FileProvider()
