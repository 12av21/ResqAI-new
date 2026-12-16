package com.example.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "offline_sos_queue")
data class OfflineSosEntity(
    @PrimaryKey val idempotencyKey: String,
    val reporterId: String,
    val reporterName: String,
    val contactInfo: String,
    val title: String,
    val category: String,
    val description: String,
    val severityInfo: String,
    val affectedPeople: Long,
    val locality: String,
    val address: String,
    val latitude: Double,
    val longitude: Double,
    val evidenceBase64: String? = null,
    val evidenceLabel: String? = null,
    val syncStatus: String = "PENDING_LOCAL", // PENDING_LOCAL, SYNCING, SYNC_FAILED
    val retryCount: Int = 0,
    val lastError: String? = null,
    val createdAtMillis: Long = System.currentTimeMillis()
)
