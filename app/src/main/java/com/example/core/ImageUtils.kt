package com.example.core

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import kotlin.math.max

object ImageUtils {
    suspend fun decodeAndCompressUri(
        context: Context,
        uri: Uri,
        maxDimension: Int = 640,
        quality: Int = 72
    ): Pair<Bitmap, String>? = withContext(Dispatchers.IO) {
        try {
            val inputBytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: return@withContext null
            val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(inputBytes, 0, inputBytes.size, options)
            val maxSide = max(options.outWidth, options.outHeight)
            var sampleSize = 1
            while (maxSide / sampleSize > maxDimension * 2) {
                sampleSize *= 2
            }
            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            val rawBitmap = BitmapFactory.decodeByteArray(inputBytes, 0, inputBytes.size, decodeOpts)
                ?: return@withContext null

            val scale = if (max(rawBitmap.width, rawBitmap.height) > maxDimension) {
                maxDimension.toFloat() / max(rawBitmap.width, rawBitmap.height).toFloat()
            } else 1f

            val scaled = if (scale < 1f) {
                Bitmap.createScaledBitmap(
                    rawBitmap,
                    (rawBitmap.width * scale).toInt().coerceAtLeast(1),
                    (rawBitmap.height * scale).toInt().coerceAtLeast(1),
                    true
                )
            } else {
                rawBitmap
            }

            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, quality, out)
            var bytes = out.toByteArray()
            if (bytes.size > 200_000) {
                out.reset()
                scaled.compress(Bitmap.CompressFormat.JPEG, 48, out)
                bytes = out.toByteArray()
            }
            val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
            scaled to base64
        } catch (_: Exception) {
            null
        }
    }

    fun decodeBase64ToBitmap(base64: String?): Bitmap? {
        if (base64.isNullOrBlank()) return null
        return try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (_: Exception) {
            null
        }
    }
}
