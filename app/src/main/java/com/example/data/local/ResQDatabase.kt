package com.example.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(entities = [OfflineSosEntity::class], version = 1, exportSchema = false)
abstract class ResQDatabase : RoomDatabase() {
    abstract fun offlineSosDao(): OfflineSosDao

    companion object {
        @Volatile
        private var INSTANCE: ResQDatabase? = null

        fun getInstance(context: Context): ResQDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    ResQDatabase::class.java,
                    "resqai_offline.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
