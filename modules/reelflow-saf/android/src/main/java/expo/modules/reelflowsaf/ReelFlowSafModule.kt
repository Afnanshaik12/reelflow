package expo.modules.reelflowsaf

import android.app.Activity
import android.app.RecoverableSecurityException
import android.content.ClipData
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.util.Log
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult
import androidx.core.content.FileProvider
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.providers.AppContextProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileNotFoundException
import java.io.FileOutputStream
import java.io.Serializable
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

private const val TAG = "ReelFlowSAF"
private const val DIR_MIME_TYPE = DocumentsContract.Document.MIME_TYPE_DIR
private const val HASH_BUFFER_SIZE = 65536 // 64 KB streaming buffer
private const val THUMB_MAX_WIDTH = 240
private const val THUMB_DIR_NAME = "reelflow_dup_thumbs"
private const val SHARE_CACHE_DIR_NAME = "reelflow_share_cache"
private const val SHARE_TEMP_MAX_AGE_MS = 60L * 60L * 1000L // 1 hour

private val DOCUMENT_PROJECTION = arrayOf(
  DocumentsContract.Document.COLUMN_DOCUMENT_ID,
  DocumentsContract.Document.COLUMN_DISPLAY_NAME,
  DocumentsContract.Document.COLUMN_MIME_TYPE,
  DocumentsContract.Document.COLUMN_SIZE,
  DocumentsContract.Document.COLUMN_FLAGS
)

private val DOCUMENT_ACCESS_PROJECTION = arrayOf(
  DocumentsContract.Document.COLUMN_DISPLAY_NAME,
  DocumentsContract.Document.COLUMN_MIME_TYPE,
  DocumentsContract.Document.COLUMN_SIZE,
  DocumentsContract.Document.COLUMN_FLAGS,
  DocumentsContract.Document.COLUMN_LAST_MODIFIED
)

private val ROOT_META_PROJECTION = arrayOf(
  DocumentsContract.Document.COLUMN_DISPLAY_NAME,
  DocumentsContract.Document.COLUMN_MIME_TYPE
)

internal data class RecoverableDeleteRequest(
  val token: String
) : Serializable

internal object RecoverableIntentSenderStore {
  private val senders = ConcurrentHashMap<String, IntentSender>()

  fun put(token: String, sender: IntentSender) {
    senders[token] = sender
  }

  fun get(token: String): IntentSender? = senders[token]

  fun remove(token: String) {
    senders.remove(token)
  }
}

internal class RecoverableDeleteContract :
  AppContextActivityResultContract<RecoverableDeleteRequest, Boolean> {

  override fun createIntent(context: Context, input: RecoverableDeleteRequest): Intent {
    val sender = requireNotNull(RecoverableIntentSenderStore.get(input.token)) {
      "Missing IntentSender for recoverable delete request"
    }
    val request = IntentSenderRequest.Builder(sender).build()
    return Intent(StartIntentSenderForResult.ACTION_INTENT_SENDER_REQUEST)
      .putExtra(StartIntentSenderForResult.EXTRA_INTENT_SENDER_REQUEST, request)
  }

  override fun parseResult(
    input: RecoverableDeleteRequest,
    resultCode: Int,
    intent: Intent?
  ): Boolean {
    RecoverableIntentSenderStore.remove(input.token)
    return resultCode == Activity.RESULT_OK
  }
}

internal data class SafPickerOptions(
  val initialUri: Uri?
) : Serializable

internal sealed class SafPickerResult : Serializable {
  data class Selected(
    val uriString: String,
    val persistedRead: Boolean,
    val persistedWrite: Boolean,
    val takeError: String?
  ) : SafPickerResult()

  data object Cancelled : SafPickerResult()
}

internal class SafDirectoryPickerContract(
  private val appContextProvider: AppContextProvider
) : AppContextActivityResultContract<SafPickerOptions, SafPickerResult> {

  private val contentResolver: ContentResolver
    get() = requireNotNull(appContextProvider.appContext.reactContext) {
      "React Application Context is null"
    }.contentResolver

  override fun createIntent(context: Context, input: SafPickerOptions): Intent {
    return Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
      addFlags(
        Intent.FLAG_GRANT_READ_URI_PERMISSION or
          Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
          Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
          Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
      )
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && input.initialUri != null) {
        putExtra(DocumentsContract.EXTRA_INITIAL_URI, input.initialUri)
      }
    }
  }

  override fun parseResult(
    input: SafPickerOptions,
    resultCode: Int,
    intent: Intent?
  ): SafPickerResult {
    if (resultCode != Activity.RESULT_OK || intent?.data == null) {
      Log.d(TAG, "Folder picker cancelled (resultCode=$resultCode)")
      return SafPickerResult.Cancelled
    }

    val treeUri = intent.data!!
    val rwMask = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
    val grantedFlags = intent.flags and rwMask
    val targetFlags = if (grantedFlags != 0) grantedFlags else Intent.FLAG_GRANT_READ_URI_PERMISSION
    var takeError: String? = null

    try {
      // Request persistable READ (and WRITE when granted by provider, enabling SAF deletion)
      contentResolver.takePersistableUriPermission(treeUri, targetFlags)
      Log.d(TAG, "takePersistableUriPermission(flags=$targetFlags) succeeded for $treeUri")
    } catch (e: SecurityException) {
      // Some providers refuse WRITE persistence; fall back safely to READ-only
      if ((targetFlags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0) {
        try {
          contentResolver.takePersistableUriPermission(treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
          Log.d(TAG, "Fallback takePersistableUriPermission(READ) succeeded for $treeUri")
        } catch (readEx: SecurityException) {
          takeError = readEx.message ?: "SecurityException taking persistable read permission"
          Log.w(TAG, "Fallback takePersistableUriPermission(READ) failed for $treeUri: $takeError")
        }
      } else {
        takeError = e.message ?: "SecurityException taking persistable read permission"
        Log.w(TAG, "takePersistableUriPermission failed for $treeUri: $takeError")
      }
    }

    val perm = findPersistedPermission(contentResolver, treeUri)
    return SafPickerResult.Selected(
      uriString = treeUri.toString(),
      persistedRead = perm?.isReadPermission == true,
      persistedWrite = perm?.isWritePermission == true,
      takeError = takeError
    )
  }
}

private fun findPersistedPermission(
  contentResolver: ContentResolver,
  targetUri: Uri
): android.content.UriPermission? {
  val targetString = targetUri.toString().trimEnd('/')
  val targetTreeId = runCatching { DocumentsContract.getTreeDocumentId(targetUri) }.getOrNull()
  val targetAuthority = targetUri.authority

  return contentResolver.persistedUriPermissions.firstOrNull { perm ->
    val permUri = perm.uri
    val permString = permUri.toString().trimEnd('/')
    if (permString == targetString) {
      return@firstOrNull true
    }
    if (targetTreeId != null && targetAuthority != null && permUri.authority == targetAuthority) {
      val permTreeId = runCatching { DocumentsContract.getTreeDocumentId(permUri) }.getOrNull()
      return@firstOrNull permTreeId == targetTreeId
    }
    false
  }
}

private class PermissionRevokedException(message: String, cause: Throwable? = null) :
  CodedException("PERMISSION_REVOKED", message, cause)

private class FolderInvalidException(message: String, cause: Throwable? = null) :
  CodedException("FOLDER_INVALID", message, cause)

class ReelFlowSafModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val contentResolver: ContentResolver
    get() = context.contentResolver

  private lateinit var directoryPickerLauncher:
    AppContextActivityResultLauncher<SafPickerOptions, SafPickerResult>

  private lateinit var recoverableDeleteLauncher:
    AppContextActivityResultLauncher<RecoverableDeleteRequest, Boolean>

  private val cancelHashingFlag = AtomicBoolean(false)

  override fun definition() = ModuleDefinition {
    Name("ReelFlowSaf")

    OnCreate {
      runCatching { cleanupStaleShareFiles() }
    }

    RegisterActivityContracts {
      directoryPickerLauncher = registerForActivityResult(
        SafDirectoryPickerContract(this@ReelFlowSafModule)
      )
      recoverableDeleteLauncher = registerForActivityResult(
        RecoverableDeleteContract()
      )
    }

    AsyncFunction("pickDirectoryAsync") Coroutine { initialUriString: String? ->
      val initialUri = initialUriString?.takeIf { it.isNotBlank() }?.let { raw ->
        runCatching { Uri.parse(raw) }.getOrNull()
      }
      val result = directoryPickerLauncher.launch(SafPickerOptions(initialUri))
      when (result) {
        is SafPickerResult.Cancelled -> null
        is SafPickerResult.Selected -> {
          val uri = Uri.parse(result.uriString)
          val displayName = resolveRootDisplayName(uri)
          mapOf(
            "uri" to result.uriString,
            "displayName" to displayName,
            "hasReadPermission" to result.persistedRead,
            "hasWritePermission" to result.persistedWrite,
            "takePermissionError" to result.takeError,
            "isTreeUri" to runCatching { DocumentsContract.isTreeUri(uri) }.getOrDefault(false),
            "persistedCount" to contentResolver.persistedUriPermissions.size
          )
        }
      }
    }

    AsyncFunction("getPermissionStatusAsync") Coroutine { uriString: String ->
      withContext(Dispatchers.IO) {
        val uri = Uri.parse(uriString.trimEnd('/'))
        val perm = findPersistedPermission(contentResolver, uri)
        val isTree = runCatching { DocumentsContract.isTreeUri(uri) }.getOrDefault(false)
        val status = mapOf(
          "uri" to uri.toString(),
          "hasReadPermission" to (perm?.isReadPermission == true),
          "hasWritePermission" to (perm?.isWritePermission == true),
          "isTreeUri" to isTree,
          "persistedTime" to (perm?.persistedTime ?: 0L),
          "totalPersistedCount" to contentResolver.persistedUriPermissions.size
        )
        Log.d(TAG, "Permission status: $status")
        status
      }
    }

    AsyncFunction("scanDirectoryAsync") Coroutine { uriString: String, maxDepth: Int, maxEntries: Int ->
      withContext(Dispatchers.IO) {
        scanTree(uriString, maxDepth.coerceIn(0, 6), maxEntries.coerceIn(1, 25000))
      }
    }

    AsyncFunction("deleteDocumentAsync") Coroutine { uriString: String ->
      val firstAttempt = withContext(Dispatchers.IO) {
        attemptDeleteDocument(uriString)
      }

      if (firstAttempt.recoverableSender != null) {
        val token = UUID.randomUUID().toString()
        RecoverableIntentSenderStore.put(token, firstAttempt.recoverableSender)
        val approved = try {
          recoverableDeleteLauncher.launch(RecoverableDeleteRequest(token))
        } catch (e: Exception) {
          RecoverableIntentSenderStore.remove(token)
          Log.w(TAG, "Failed launching system delete confirmation: ${e.message}")
          return@Coroutine mapOf(
            "status" to "failed",
            "uri" to uriString,
            "message" to "Could not open Android's confirmation dialog to delete this video."
          )
        } finally {
          RecoverableIntentSenderStore.remove(token)
        }

        if (!approved) {
          return@Coroutine mapOf(
            "status" to "cancelled",
            "uri" to uriString,
            "message" to "Deletion was cancelled in the system confirmation dialog."
          )
        }

        val retryAttempt = withContext(Dispatchers.IO) {
          attemptDeleteDocument(uriString)
        }
        return@Coroutine mapOf(
          "status" to retryAttempt.status,
          "uri" to uriString,
          "message" to retryAttempt.message
        )
      }

      mapOf(
        "status" to firstAttempt.status,
        "uri" to uriString,
        "message" to firstAttempt.message
      )
    }

    AsyncFunction("checkDocumentsAccessAsync") Coroutine { uris: List<String> ->
      withContext(Dispatchers.IO) {
        uris.map { raw -> checkSingleDocumentAccess(raw) }
      }
    }

    AsyncFunction("resetDuplicateScanCancel") {
      cancelHashingFlag.set(false)
    }

    AsyncFunction("cancelDuplicateScan") {
      cancelHashingFlag.set(true)
    }

    AsyncFunction("hashDocumentSha256Async") Coroutine { uriString: String ->
      withContext(Dispatchers.IO) {
        computeDocumentSha256(uriString)
      }
    }

    AsyncFunction("extractVideoMetadataAsync") Coroutine { uriString: String, cacheKey: String ->
      withContext(Dispatchers.IO) {
        extractVideoMetadataAndThumbnail(uriString, cacheKey)
      }
    }

    AsyncFunction("shareVideoAsync") Coroutine { uriString: String, mimeTypeHint: String?, displayName: String? ->
      val prepared = withContext(Dispatchers.IO) {
        prepareShareIntentData(uriString, mimeTypeHint, displayName)
      }

      if (prepared.errorStatus != null || prepared.shareUri == null) {
        return@Coroutine mapOf(
          "status" to (prepared.errorStatus ?: "failed"),
          "usedTempCopy" to false,
          "message" to (prepared.errorMessage ?: "Unable to share this video.")
        )
      }

      val activity = appContext.currentActivity
        ?: return@Coroutine mapOf(
          "status" to "failed",
          "usedTempCopy" to prepared.usedTempCopy,
          "message" to "App activity is unavailable to open Android's share sheet."
        )

      try {
        launchShareChooser(activity, prepared.shareUri, prepared.mimeType, prepared.label)
        mapOf(
          "status" to "opened",
          "usedTempCopy" to prepared.usedTempCopy,
          "message" to "Share sheet opened."
        )
      } catch (e: Exception) {
        Log.w(TAG, "Direct share failed for $uriString (${e.message}); trying temp FileProvider copy")
        if (!prepared.usedTempCopy) {
          val fallback = withContext(Dispatchers.IO) {
            copyToShareFileProviderUri(Uri.parse(uriString.trim()), prepared.mimeType, prepared.label)
          }
          if (fallback.shareUri != null) {
            return@Coroutine try {
              launchShareChooser(activity, fallback.shareUri, fallback.mimeType, fallback.label)
              mapOf(
                "status" to "opened",
                "usedTempCopy" to true,
                "message" to "Share sheet opened."
              )
            } catch (fallbackErr: Exception) {
              Log.w(TAG, "Fallback FileProvider share failed: ${fallbackErr.message}")
              mapOf(
                "status" to "failed",
                "usedTempCopy" to true,
                "message" to (fallbackErr.message ?: "Could not open Android's share sheet.")
              )
            }
          }
          return@Coroutine mapOf(
            "status" to (fallback.errorStatus ?: "failed"),
            "usedTempCopy" to false,
            "message" to (fallback.errorMessage ?: "Unable to prepare this video for sharing.")
          )
        }

        mapOf(
          "status" to "failed",
          "usedTempCopy" to prepared.usedTempCopy,
          "message" to (e.message ?: "Could not open Android's share sheet.")
        )
      }
    }

    AsyncFunction("cleanupShareCacheAsync").Coroutine<Unit> {
      withContext(Dispatchers.IO) {
        cleanupStaleShareFiles()
      }
    }
  }

  private data class PreparedShareData(
    val shareUri: Uri? = null,
    val mimeType: String = "video/*",
    val label: String = "Reel",
    val usedTempCopy: Boolean = false,
    val errorStatus: String? = null,
    val errorMessage: String? = null
  )

  private fun cleanupStaleShareFiles() {
    val dir = File(context.cacheDir, SHARE_CACHE_DIR_NAME)
    if (!dir.exists()) return
    val cutoff = System.currentTimeMillis() - SHARE_TEMP_MAX_AGE_MS
    dir.listFiles()?.forEach { file ->
      if (file.isFile && file.lastModified() < cutoff) {
        runCatching { file.delete() }
      }
    }
  }

  private fun sanitizeShareFileName(raw: String?, mimeType: String): String {
    val ext = when (mimeType.lowercase()) {
      "video/webm" -> ".webm"
      "video/x-matroska" -> ".mkv"
      "video/quicktime" -> ".mov"
      "video/3gpp" -> ".3gp"
      else -> ".mp4"
    }
    val base = (raw ?: "reelflow_video")
      .replace(Regex("[\\\\/:*?\"<>|\\s]+"), "_")
      .trim('_')
      .take(48)
      .ifEmpty { "reelflow_video" }
    val hasExt = base.contains('.') && base.substringAfterLast('.').length in 2..5
    return if (hasExt) base else "$base$ext"
  }

  private fun resolveShareMimeType(uri: Uri, hint: String?): String {
    val providerMime = runCatching { contentResolver.getType(uri) }.getOrNull()
    if (!providerMime.isNullOrBlank() && providerMime.startsWith("video/")) {
      return providerMime
    }
    if (!hint.isNullOrBlank() && hint.startsWith("video/")) {
      return hint
    }
    return "video/*"
  }

  private fun prepareShareIntentData(
    rawUriString: String,
    mimeTypeHint: String?,
    displayName: String?
  ): PreparedShareData {
    cleanupStaleShareFiles()
    val cleanUriString = rawUriString.trim()
    val uri = runCatching { Uri.parse(cleanUriString) }.getOrNull()
      ?: return PreparedShareData(
        errorStatus = "failed",
        errorMessage = "Invalid video URI."
      )

    val label = displayName?.takeIf { it.isNotBlank() } ?: "Reel"
    val mimeType = resolveShareMimeType(uri, mimeTypeHint)

    if (uri.scheme == ContentResolver.SCHEME_CONTENT) {
      // Verify the file exists and is readable without copying or modifying bytes
      return try {
        contentResolver.openInputStream(uri)?.use { stream ->
          // Read 1 byte only? No, opening the stream verifies existence & permission safely
          stream.available()
        } ?: return PreparedShareData(
          errorStatus = "missing",
          errorMessage = "This video file no longer exists on your device."
        )
        PreparedShareData(
          shareUri = uri,
          mimeType = mimeType,
          label = label,
          usedTempCopy = false
        )
      } catch (_: FileNotFoundException) {
        PreparedShareData(
          errorStatus = "missing",
          errorMessage = "This video file no longer exists on your device."
        )
      } catch (_: SecurityException) {
        PreparedShareData(
          errorStatus = "permission_denied",
          errorMessage = "Permission to access this video was revoked. Re-select the folder to share it."
        )
      } catch (e: Exception) {
        Log.w(TAG, "Unable to open SAF URI directly for share: ${e.message}")
        copyToShareFileProviderUri(uri, mimeType, label)
      }
    }

    // For non-content URIs, copy safely into our FileProvider cache (never expose file://)
    return copyToShareFileProviderUri(uri, mimeType, label)
  }

  private fun copyToShareFileProviderUri(
    sourceUri: Uri,
    mimeType: String,
    label: String
  ): PreparedShareData {
    val shareDir = File(context.cacheDir, SHARE_CACHE_DIR_NAME)
    if (!shareDir.exists()) {
      shareDir.mkdirs()
    }
    val safeName = sanitizeShareFileName(label, mimeType)
    val tempFile = File(shareDir, "${System.currentTimeMillis()}_$safeName")

    return try {
      val inputStream = contentResolver.openInputStream(sourceUri)
        ?: return PreparedShareData(
          errorStatus = "missing",
          errorMessage = "This video file could not be read from your device."
        )

      val buffer = ByteArray(HASH_BUFFER_SIZE)
      inputStream.use { input ->
        FileOutputStream(tempFile).use { output ->
          while (true) {
            val read = input.read(buffer)
            if (read <= 0) break
            output.write(buffer, 0, read)
          }
          output.flush()
        }
      }

      if (!tempFile.exists() || tempFile.length() == 0L) {
        runCatching { tempFile.delete() }
        return PreparedShareData(
          errorStatus = "failed",
          errorMessage = "Could not prepare video file for sharing."
        )
      }

      val authority = "${context.packageName}.reelflow.shareprovider"
      val contentUri = FileProvider.getUriForFile(context, authority, tempFile)
      PreparedShareData(
        shareUri = contentUri,
        mimeType = mimeType,
        label = label,
        usedTempCopy = true
      )
    } catch (_: FileNotFoundException) {
      runCatching { tempFile.delete() }
      PreparedShareData(
        errorStatus = "missing",
        errorMessage = "This video file no longer exists on your device."
      )
    } catch (_: SecurityException) {
      runCatching { tempFile.delete() }
      PreparedShareData(
        errorStatus = "permission_denied",
        errorMessage = "Permission denied while reading this video for sharing."
      )
    } catch (e: Exception) {
      runCatching { tempFile.delete() }
      Log.w(TAG, "Failed creating temp share copy: ${e.message}")
      PreparedShareData(
        errorStatus = "failed",
        errorMessage = "Unable to prepare this video for sharing: ${e.message ?: "Unknown error"}"
      )
    }
  }

  private fun launchShareChooser(
    activity: Activity,
    shareUri: Uri,
    mimeType: String,
    label: String
  ) {
    val sendIntent = Intent(Intent.ACTION_SEND).apply {
      type = mimeType
      putExtra(Intent.EXTRA_STREAM, shareUri)
      // ClipData ensures temporary read permission propagates across Android's chooser to all targets
      clipData = ClipData.newRawUri(label, shareUri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    val chooser = Intent.createChooser(sendIntent, "Share Reel").apply {
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    activity.startActivity(chooser)
  }

  private fun computeDocumentSha256(rawUriString: String): Map<String, Any?> {
    val cleanUriString = rawUriString.trim()
    val uri = runCatching { Uri.parse(cleanUriString) }.getOrNull()
      ?: return mapOf(
        "uri" to cleanUriString,
        "status" to "error",
        "hash" to null,
        "bytesRead" to 0L,
        "error" to "Invalid video URI"
      )

    if (uri.scheme != ContentResolver.SCHEME_CONTENT) {
      return mapOf(
        "uri" to cleanUriString,
        "status" to "error",
        "hash" to null,
        "bytesRead" to 0L,
        "error" to "Expected content:// SAF URI"
      )
    }

    if (cancelHashingFlag.get()) {
      return mapOf(
        "uri" to cleanUriString,
        "status" to "cancelled",
        "hash" to null,
        "bytesRead" to 0L,
        "error" to null
      )
    }

    return try {
      val inputStream = contentResolver.openInputStream(uri)
        ?: return mapOf(
          "uri" to cleanUriString,
          "status" to "missing",
          "hash" to null,
          "bytesRead" to 0L,
          "error" to "Unable to open input stream"
        )

      val digest = MessageDigest.getInstance("SHA-256")
      val buffer = ByteArray(HASH_BUFFER_SIZE)
      var totalBytes = 0L

      inputStream.use { stream ->
        while (true) {
          if (cancelHashingFlag.get()) {
            return mapOf(
              "uri" to cleanUriString,
              "status" to "cancelled",
              "hash" to null,
              "bytesRead" to totalBytes,
              "error" to null
            )
          }
          val read = stream.read(buffer)
          if (read <= 0) break
          digest.update(buffer, 0, read)
          totalBytes += read
        }
      }

      val hashBytes = digest.digest()
      val hexChars = CharArray(hashBytes.size * 2)
      val hexAlphabet = "0123456789abcdef"
      for (i in hashBytes.indices) {
        val v = hashBytes[i].toInt() and 0xFF
        hexChars[i * 2] = hexAlphabet[v ushr 4]
        hexChars[i * 2 + 1] = hexAlphabet[v and 0x0F]
      }

      mapOf(
        "uri" to cleanUriString,
        "status" to "ok",
        "hash" to String(hexChars),
        "bytesRead" to totalBytes,
        "error" to null
      )
    } catch (e: FileNotFoundException) {
      mapOf(
        "uri" to cleanUriString,
        "status" to "missing",
        "hash" to null,
        "bytesRead" to 0L,
        "error" to (e.message ?: "File not found")
      )
    } catch (se: SecurityException) {
      mapOf(
        "uri" to cleanUriString,
        "status" to "permission_denied",
        "hash" to null,
        "bytesRead" to 0L,
        "error" to (se.message ?: "Permission denied")
      )
    } catch (e: Exception) {
      Log.w(TAG, "SHA-256 hashing failed for $cleanUriString: ${e.message}")
      mapOf(
        "uri" to cleanUriString,
        "status" to "error",
        "hash" to null,
        "bytesRead" to 0L,
        "error" to (e.message ?: "Unknown hashing error")
      )
    }
  }

  private fun extractVideoMetadataAndThumbnail(
    rawUriString: String,
    rawCacheKey: String
  ): Map<String, Any?> {
    val cleanUriString = rawUriString.trim()
    val safeKey = rawCacheKey.replace(Regex("[^a-zA-Z0-9_-]"), "").take(32).ifEmpty {
      UUID.randomUUID().toString().replace("-", "").take(16)
    }

    val uri = runCatching { Uri.parse(cleanUriString) }.getOrNull()
      ?: return mapOf(
        "uri" to cleanUriString,
        "width" to 0,
        "height" to 0,
        "durationMs" to 0L,
        "thumbnailUri" to null
      )

    var width = 0
    var height = 0
    var durationMs = 0L
    var thumbnailUri: String? = null

    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(context, uri)
      val rawW = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      val rawH = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L

      if (rotation == 90 || rotation == 270) {
        width = rawH
        height = rawW
      } else {
        width = rawW
        height = rawH
      }

      val thumbDir = File(context.cacheDir, THUMB_DIR_NAME)
      if (!thumbDir.exists()) {
        thumbDir.mkdirs()
      }
      val thumbFile = File(thumbDir, "dup_$safeKey.jpg")
      if (thumbFile.exists() && thumbFile.length() > 0L) {
        thumbnailUri = Uri.fromFile(thumbFile).toString()
      } else {
        val sampleTimeUs = if (durationMs > 1000L) 500_000L else 0L
        val frame: Bitmap? = runCatching {
          retriever.getFrameAtTime(sampleTimeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        }.getOrNull() ?: runCatching {
          retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        }.getOrNull()

        if (frame != null) {
          val scaled = try {
            if (frame.width > THUMB_MAX_WIDTH && frame.width > 0 && frame.height > 0) {
              val targetH = ((frame.height.toFloat() / frame.width.toFloat()) * THUMB_MAX_WIDTH)
                .toInt()
                .coerceAtLeast(1)
              Bitmap.createScaledBitmap(frame, THUMB_MAX_WIDTH, targetH, true)
            } else {
              frame
            }
          } catch (_: Exception) {
            frame
          }

          try {
            FileOutputStream(thumbFile).use { out ->
              scaled.compress(Bitmap.CompressFormat.JPEG, 78, out)
            }
            if (thumbFile.exists() && thumbFile.length() > 0L) {
              thumbnailUri = Uri.fromFile(thumbFile).toString()
            }
          } catch (e: Exception) {
            Log.w(TAG, "Failed writing thumbnail cache for $safeKey: ${e.message}")
          } finally {
            if (scaled !== frame) {
              scaled.recycle()
            }
            frame.recycle()
          }
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "Metadata extraction failed for $cleanUriString: ${e.message}")
    } finally {
      runCatching { retriever.release() }
    }

    return mapOf(
      "uri" to cleanUriString,
      "width" to width,
      "height" to height,
      "durationMs" to durationMs,
      "thumbnailUri" to thumbnailUri
    )
  }

  private data class DeleteAttemptResult(
    val status: String,
    val message: String,
    val recoverableSender: IntentSender? = null
  )

  private fun attemptDeleteDocument(rawUriString: String): DeleteAttemptResult {
    val cleanUriString = rawUriString.trim()
    if (cleanUriString.isEmpty()) {
      return DeleteAttemptResult("failed", "Invalid video URI.")
    }

    val uri = runCatching { Uri.parse(cleanUriString) }.getOrNull()
      ?: return DeleteAttemptResult("failed", "Could not parse video URI.")

    if (uri.scheme != ContentResolver.SCHEME_CONTENT) {
      return DeleteAttemptResult(
        "unsupported",
        "Only Android Storage Access Framework (content://) videos can be deleted from ReelFlow."
      )
    }

    val perm = findPersistedPermission(contentResolver, uri)
    val hasWritePermission = perm?.isWritePermission == true
    val isTree = runCatching { DocumentsContract.isTreeUri(uri) }.getOrDefault(false)

    // Inspect document metadata & FLAG_SUPPORTS_DELETE first
    var docExists = false
    var docFlags = 0
    var hasFlagsColumn = false
    try {
      val cursor = contentResolver.query(uri, DOCUMENT_ACCESS_PROJECTION, null, null, null)
      if (cursor == null) {
        if (perm?.isReadPermission != true) {
          return DeleteAttemptResult(
            "permission_required",
            "Folder access was revoked. Re-select the folder in ReelFlow to restore access."
          )
        }
        return DeleteAttemptResult(
          "not_found",
          "This video file could not be found on your device."
        )
      }
      cursor.use { c ->
        if (c.moveToFirst()) {
          docExists = true
          val flagsIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_FLAGS)
          if (flagsIdx >= 0 && !c.isNull(flagsIdx)) {
            hasFlagsColumn = true
            docFlags = c.getInt(flagsIdx)
          }
        }
      }
    } catch (e: FileNotFoundException) {
      return DeleteAttemptResult(
        "not_found",
        "This video file no longer exists on your device."
      )
    } catch (se: SecurityException) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && se is RecoverableSecurityException) {
        return DeleteAttemptResult(
          "permission_required",
          "Android requires confirmation to access this video.",
          se.userAction.actionIntent.intentSender
        )
      }
      return DeleteAttemptResult(
        "permission_required",
        "Android denied access to this video. Re-select the folder to grant delete permission."
      )
    } catch (e: Exception) {
      Log.w(TAG, "Metadata check before delete failed for $cleanUriString: ${e.message}")
    }

    if (!docExists) {
      return DeleteAttemptResult(
        "not_found",
        "This video file no longer exists on your device."
      )
    }

    if (isTree && !hasWritePermission) {
      return DeleteAttemptResult(
        "permission_required",
        "Delete permission is needed for this folder. Re-select the folder and allow access to permanently delete videos."
      )
    }

    if (hasFlagsColumn && (docFlags and DocumentsContract.Document.FLAG_SUPPORTS_DELETE) == 0) {
      return DeleteAttemptResult(
        "unsupported",
        "Your device's storage provider does not allow deleting this video."
      )
    }

    return try {
      val deleted = DocumentsContract.deleteDocument(contentResolver, uri)
      if (deleted) {
        Log.d(TAG, "DocumentsContract.deleteDocument succeeded for $cleanUriString")
        DeleteAttemptResult("deleted", "Video permanently deleted from your device.")
      } else {
        Log.w(TAG, "DocumentsContract.deleteDocument returned false for $cleanUriString")
        DeleteAttemptResult(
          "failed",
          "Android did not delete this video. The file is still on your device."
        )
      }
    } catch (e: FileNotFoundException) {
      DeleteAttemptResult("not_found", "This video file no longer exists on your device.")
    } catch (se: SecurityException) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && se is RecoverableSecurityException) {
        Log.d(TAG, "RecoverableSecurityException deleting $cleanUriString; prompting user")
        DeleteAttemptResult(
          "permission_required",
          "Android requires your confirmation to delete this video.",
          se.userAction.actionIntent.intentSender
        )
      } else {
        Log.w(TAG, "SecurityException deleting $cleanUriString: ${se.message}")
        DeleteAttemptResult(
          "permission_required",
          "Android denied delete permission for this video. Re-select the folder to grant access or delete it from your Files app."
        )
      }
    } catch (e: UnsupportedOperationException) {
      Log.w(TAG, "UnsupportedOperationException deleting $cleanUriString: ${e.message}")
      DeleteAttemptResult(
        "unsupported",
        "This storage provider does not support deleting videos directly."
      )
    } catch (e: IllegalArgumentException) {
      Log.w(TAG, "IllegalArgumentException deleting $cleanUriString: ${e.message}")
      DeleteAttemptResult(
        "unsupported",
        "This video reference cannot be deleted through Android Storage Access Framework."
      )
    } catch (e: Exception) {
      Log.w(TAG, "Failed deleting $cleanUriString: ${e.message}")
      DeleteAttemptResult(
        "failed",
        "Unable to delete this video: ${e.message ?: "Unknown error"}"
      )
    }
  }

  private fun checkSingleDocumentAccess(rawUriString: String): Map<String, Any?> {
    val cleanUriString = rawUriString.trim()
    val uri = runCatching { Uri.parse(cleanUriString) }.getOrNull()
      ?: return mapOf(
        "uri" to cleanUriString,
        "status" to "missing",
        "name" to null,
        "mimeType" to null,
        "size" to -1L,
        "canDelete" to false,
        "hasReadPermission" to false,
        "hasWritePermission" to false
      )

    if (uri.scheme != ContentResolver.SCHEME_CONTENT) {
      return mapOf(
        "uri" to cleanUriString,
        "status" to "unknown",
        "name" to null,
        "mimeType" to null,
        "size" to -1L,
        "canDelete" to false,
        "hasReadPermission" to false,
        "hasWritePermission" to false
      )
    }

    val perm = findPersistedPermission(contentResolver, uri)
    val hasRead = perm?.isReadPermission == true
    val hasWrite = perm?.isWritePermission == true

    return try {
      val cursor = contentResolver.query(uri, DOCUMENT_ACCESS_PROJECTION, null, null, null)
      if (cursor == null) {
        return mapOf(
          "uri" to cleanUriString,
          "status" to if (hasRead) "missing" else "permission_denied",
          "name" to null,
          "mimeType" to null,
          "size" to -1L,
          "canDelete" to false,
          "hasReadPermission" to hasRead,
          "hasWritePermission" to hasWrite
        )
      }
      cursor.use { c ->
        if (!c.moveToFirst()) {
          mapOf(
            "uri" to cleanUriString,
            "status" to "missing",
            "name" to null,
            "mimeType" to null,
            "size" to -1L,
            "canDelete" to false,
            "hasReadPermission" to hasRead,
            "hasWritePermission" to hasWrite
          )
        } else {
          val nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
          val mimeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
          val sizeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
          val flagsIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_FLAGS)
          val lastModIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
          val name = if (nameIdx >= 0 && !c.isNull(nameIdx)) c.getString(nameIdx) else null
          val mimeType = if (mimeIdx >= 0 && !c.isNull(mimeIdx)) c.getString(mimeIdx) else null
          val size = if (sizeIdx >= 0 && !c.isNull(sizeIdx)) c.getLong(sizeIdx) else -1L
          val flags = if (flagsIdx >= 0 && !c.isNull(flagsIdx)) c.getInt(flagsIdx) else 0
          val lastModified = if (lastModIdx >= 0 && !c.isNull(lastModIdx)) c.getLong(lastModIdx) else 0L
          val supportsDelete = (flags and DocumentsContract.Document.FLAG_SUPPORTS_DELETE) != 0

          mapOf(
            "uri" to cleanUriString,
            "status" to "available",
            "name" to name,
            "mimeType" to mimeType,
            "size" to size,
            "lastModified" to lastModified,
            "canDelete" to (hasWrite && supportsDelete),
            "hasReadPermission" to hasRead,
            "hasWritePermission" to hasWrite
          )
        }
      }
    } catch (_: FileNotFoundException) {
      mapOf(
        "uri" to cleanUriString,
        "status" to "missing",
        "name" to null,
        "mimeType" to null,
        "size" to -1L,
        "canDelete" to false,
        "hasReadPermission" to hasRead,
        "hasWritePermission" to hasWrite
      )
    } catch (_: SecurityException) {
      mapOf(
        "uri" to cleanUriString,
        "status" to "permission_denied",
        "name" to null,
        "mimeType" to null,
        "size" to -1L,
        "canDelete" to false,
        "hasReadPermission" to hasRead,
        "hasWritePermission" to hasWrite
      )
    } catch (e: Exception) {
      Log.w(TAG, "Error checking access for $cleanUriString: ${e.message}")
      mapOf(
        "uri" to cleanUriString,
        "status" to "unknown",
        "name" to null,
        "mimeType" to null,
        "size" to -1L,
        "canDelete" to false,
        "hasReadPermission" to hasRead,
        "hasWritePermission" to hasWrite
      )
    }
  }

  private fun resolveRootDisplayName(treeUri: Uri): String? {
    return try {
      val rootDocId = if (DocumentsContract.isDocumentUri(context, treeUri)) {
        DocumentsContract.getDocumentId(treeUri)
      } else {
        DocumentsContract.getTreeDocumentId(treeUri)
      }
      val rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId)
      contentResolver.query(rootDocUri, ROOT_META_PROJECTION, null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
          val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
          if (nameIdx >= 0 && !cursor.isNull(nameIdx)) cursor.getString(nameIdx) else null
        } else {
          null
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "Unable to resolve root display name for $treeUri: ${e.message}")
      null
    }
  }

  private fun scanTree(
    rawUriString: String,
    maxDepth: Int,
    maxEntries: Int
  ): Map<String, Any?> {
    val cleanUriString = rawUriString.trimEnd('/')
    val treeUri = Uri.parse(cleanUriString)

    if (treeUri.scheme != ContentResolver.SCHEME_CONTENT) {
      throw FolderInvalidException("Expected a content:// SAF URI, got: $cleanUriString")
    }

    val isTree = DocumentsContract.isTreeUri(treeUri)
    val rootDocId = try {
      if (isTree) {
        // Prefer the specific document segment if present (e.g. a picked subfolder URI);
        // otherwise fall back to the tree root ID.
        if (DocumentsContract.isDocumentUri(context, treeUri)) {
          DocumentsContract.getDocumentId(treeUri)
        } else {
          DocumentsContract.getTreeDocumentId(treeUri)
        }
      } else if (DocumentsContract.isDocumentUri(context, treeUri)) {
        DocumentsContract.getDocumentId(treeUri)
      } else {
        throw FolderInvalidException("URI is neither a SAF tree nor document URI: $cleanUriString")
      }
    } catch (e: Exception) {
      if (e is CodedException) throw e
      throw FolderInvalidException("Could not parse SAF document ID from $cleanUriString", e)
    }

    val persisted = findPersistedPermission(contentResolver, treeUri)
    val hasReadPermission = persisted?.isReadPermission == true
    val hasWritePermission = persisted?.isWritePermission == true
    val rootName = resolveRootDisplayName(treeUri)

    Log.d(
      TAG,
      "scanTree start uri=$cleanUriString rootDocId=$rootDocId rootName=$rootName " +
        "isTree=$isTree persistedRead=$hasReadPermission"
    )

    // BFS over child documents using DocumentsContract.buildChildDocumentsUriUsingTree().
    // Unlike expo-file-system's DocumentFile.fromTreeUri(), this accurately descends into
    // nested subfolders without ever re-listing the root tree.
    val queue = ArrayDeque<Pair<String, Int>>()
    val visitedDirIds = HashSet<String>()
    val entries = ArrayList<Map<String, Any?>>()
    var directoriesVisited = 0
    var documentsDiscovered = 0
    var truncated = false
    var queryErrors = 0

    queue.add(rootDocId to 0)
    visitedDirIds.add(rootDocId)

    try {
      while (queue.isNotEmpty()) {
        val (currentDocId, depth) = queue.removeFirst()
        directoriesVisited += 1

        val childrenUri = if (isTree) {
          DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, currentDocId)
        } else {
          DocumentsContract.buildChildDocumentsUri(treeUri.authority, currentDocId)
        }

        val cursor = try {
          contentResolver.query(childrenUri, DOCUMENT_PROJECTION, null, null, null)
        } catch (se: SecurityException) {
          // If the root query itself throws SecurityException, permission is genuinely revoked
          if (depth == 0) {
            throw PermissionRevokedException(
              "Read permission revoked or denied for folder: $cleanUriString",
              se
            )
          }
          Log.w(TAG, "SecurityException querying subfolder $currentDocId: ${se.message}")
          queryErrors += 1
          continue
        } catch (e: Exception) {
          if (depth == 0) {
            throw FolderInvalidException("Failed to query folder contents: ${e.message}", e)
          }
          Log.w(TAG, "Error querying subfolder $currentDocId: ${e.message}")
          queryErrors += 1
          continue
        }

        if (cursor == null) {
          Log.w(TAG, "Null cursor returned for childrenUri=$childrenUri")
          if (depth == 0 && !hasReadPermission) {
            throw PermissionRevokedException(
              "No read permission and null cursor returned for folder: $cleanUriString"
            )
          }
          queryErrors += 1
          continue
        }

        cursor.use { c ->
          val idIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
          val nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
          val mimeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
          val sizeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
          val flagsIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_FLAGS)

          while (c.moveToNext()) {
            val docId = if (idIdx >= 0 && !c.isNull(idIdx)) c.getString(idIdx) else null
            if (docId.isNullOrEmpty()) {
              continue
            }

            documentsDiscovered += 1
            if (documentsDiscovered > maxEntries) {
              truncated = true
              break
            }

            val name = if (nameIdx >= 0 && !c.isNull(nameIdx)) c.getString(nameIdx) else ""
            val mimeType = if (mimeIdx >= 0 && !c.isNull(mimeIdx)) c.getString(mimeIdx) else null
            val size = if (sizeIdx >= 0 && !c.isNull(sizeIdx)) c.getLong(sizeIdx) else -1L
            val flags = if (flagsIdx >= 0 && !c.isNull(flagsIdx)) c.getInt(flagsIdx) else 0
            val supportsDelete = (flags and DocumentsContract.Document.FLAG_SUPPORTS_DELETE) != 0
            val isDir = mimeType == DIR_MIME_TYPE

            val childDocUri = if (isTree) {
              DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
            } else {
              DocumentsContract.buildDocumentUri(treeUri.authority, docId)
            }

            if (isDir) {
              val isHidden = name.startsWith(".")
              if (!isHidden && depth < maxDepth && visitedDirIds.add(docId)) {
                queue.add(docId to (depth + 1))
              }
            } else {
              entries.add(
                mapOf(
                  "uri" to childDocUri.toString(),
                  "docId" to docId,
                  "name" to name,
                  "mimeType" to mimeType,
                  "size" to size,
                  "depth" to depth,
                  "flags" to flags,
                  "supportsDelete" to supportsDelete
                )
              )
            }
          }
        }

        if (truncated) {
          break
        }
      }
    } catch (e: CodedException) {
      throw e
    } catch (se: SecurityException) {
      throw PermissionRevokedException("Read permission denied for folder: $cleanUriString", se)
    } catch (e: Exception) {
      throw FolderInvalidException("Unexpected error scanning folder: ${e.message}", e)
    }

    Log.d(
      TAG,
      "scanTree done root=$rootName dirs=$directoriesVisited docs=$documentsDiscovered " +
        "files=${entries.size} queryErrors=$queryErrors truncated=$truncated"
    )

    return mapOf(
      "folderUri" to cleanUriString,
      "folderName" to rootName,
      "rootDocId" to rootDocId,
      "isTreeUri" to isTree,
      "hasReadPermission" to hasReadPermission,
      "hasWritePermission" to hasWritePermission,
      "directoriesVisited" to directoriesVisited,
      "documentsDiscovered" to documentsDiscovered,
      "queryErrors" to queryErrors,
      "truncated" to truncated,
      "entries" to entries
    )
  }
}
