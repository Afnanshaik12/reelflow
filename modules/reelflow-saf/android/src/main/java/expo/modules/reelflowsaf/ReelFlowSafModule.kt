package expo.modules.reelflowsaf

import android.app.Activity
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.util.Log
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
import java.io.Serializable

private const val TAG = "ReelFlowSAF"
private const val DIR_MIME_TYPE = DocumentsContract.Document.MIME_TYPE_DIR

private val DOCUMENT_PROJECTION = arrayOf(
  DocumentsContract.Document.COLUMN_DOCUMENT_ID,
  DocumentsContract.Document.COLUMN_DISPLAY_NAME,
  DocumentsContract.Document.COLUMN_MIME_TYPE,
  DocumentsContract.Document.COLUMN_SIZE
)

private val ROOT_META_PROJECTION = arrayOf(
  DocumentsContract.Document.COLUMN_DISPLAY_NAME,
  DocumentsContract.Document.COLUMN_MIME_TYPE
)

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
    val grantedFlags = intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION
    val readFlags = if (grantedFlags != 0) grantedFlags else Intent.FLAG_GRANT_READ_URI_PERMISSION
    var takeError: String? = null

    try {
      // Request persistable READ permission explicitly (never ask for unnecessary write access)
      contentResolver.takePersistableUriPermission(treeUri, readFlags)
      Log.d(TAG, "takePersistableUriPermission(READ) succeeded for $treeUri")
    } catch (e: SecurityException) {
      takeError = e.message ?: "SecurityException taking persistable read permission"
      Log.w(TAG, "takePersistableUriPermission failed for $treeUri: $takeError")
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

  override fun definition() = ModuleDefinition {
    Name("ReelFlowSaf")

    RegisterActivityContracts {
      directoryPickerLauncher = registerForActivityResult(
        SafDirectoryPickerContract(this@ReelFlowSafModule)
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
                  "depth" to depth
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
      "directoriesVisited" to directoriesVisited,
      "documentsDiscovered" to documentsDiscovered,
      "queryErrors" to queryErrors,
      "truncated" to truncated,
      "entries" to entries
    )
  }
}
