package com.example.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface OfflineSosDao {
    @Query("SELECT * FROM offline_sos_queue WHERE reporterId = :reporterId ORDER BY createdAtMillis DESC")
    fun observePendingForUser(reporterId: String): Flow<List<OfflineSosEntity>>

    @Query("SELECT * FROM offline_sos_queue WHERE reporterId = :reporterId ORDER BY createdAtMillis ASC")
    suspend fun getAllForUserOnce(reporterId: String): List<OfflineSosEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: OfflineSosEntity)

    @Query("UPDATE offline_sos_queue SET syncStatus = :status, retryCount = :retryCount, lastError = :lastError WHERE idempotencyKey = :key")
    suspend fun updateSyncState(key: String, status: String, retryCount: Int, lastError: String?)

    @Query("DELETE FROM offline_sos_queue WHERE idempotencyKey = :key")
    suspend fun deleteByKey(key: String)
}
