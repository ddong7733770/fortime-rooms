package kr.fortime.rooms

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.FloorsClimbedRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.reflect.KClass

/** 헬스 커넥트에서 하루 합계만 읽습니다. 쓰지 않고, 낱낱의 기록은 휴대폰 밖으로 보내지 않습니다 */
class Health(private val context: Context) {
    private val zone = ZoneId.of("Asia/Seoul") // 방의 하루는 한국 시간 자정에 바뀝니다

    fun state(): String = when (HealthConnectClient.getSdkStatus(context, PROVIDER)) {
        HealthConnectClient.SDK_AVAILABLE -> "ok"
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "install"
        else -> "none"
    }

    fun needs(metric: String): Set<String> = when (metric) {
        "run" -> setOf(HealthPermission.getReadPermission(ExerciseSessionRecord::class), HealthPermission.getReadPermission(DistanceRecord::class))
        "walk" -> setOf(HealthPermission.getReadPermission(DistanceRecord::class))
        "steps" -> setOf(HealthPermission.getReadPermission(StepsRecord::class))
        "floors" -> setOf(HealthPermission.getReadPermission(FloorsClimbedRecord::class))
        else -> error("모르는 종류예요")
    }

    private val client get() = HealthConnectClient.getOrCreate(context, PROVIDER)
    suspend fun granted(metric: String) = state() == "ok" && client.permissionController.getGrantedPermissions().containsAll(needs(metric))

    suspend fun read(metric: String, from: LocalDate, to: LocalDate): Map<String, Long> {
        val start = from.atStartOfDay(zone).toInstant()
        val end = minOf(to.plusDays(1).atStartOfDay(zone).toInstant(), Instant.now())
        if (!start.isBefore(end)) return emptyMap()
        val sums = pick(
            when (metric) {
                "walk" -> all(DistanceRecord::class, start, end).map { entry(it.startTime, it.metadata, it.distance.inMeters) }
                "steps" -> all(StepsRecord::class, start, end).map { entry(it.startTime, it.metadata, it.count.toDouble()) }
                "floors" -> all(FloorsClimbedRecord::class, start, end).map { entry(it.startTime, it.metadata, it.floors) }
                "run" -> runs(start, end)
                else -> error("모르는 종류예요")
            },
        )
        // 기록이 없는 날은 0으로 보내, 건강 앱에서 지운 기록이 방에 남지 않게 합니다
        return generateSequence(from) { it.plusDays(1) }.takeWhile { !it.isAfter(to) }.associate { it.toString() to (sums[it.toString()] ?: 0L) }
    }

    /** 달리기로 기록된 운동 시간 안의 거리만 더합니다 */
    private suspend fun runs(start: Instant, end: Instant): List<Entry> {
        val types = setOf(ExerciseSessionRecord.EXERCISE_TYPE_RUNNING, ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL)
        val sessions = all(ExerciseSessionRecord::class, start, end).filter { it.exerciseType in types && !manual(it.metadata) }
        if (sessions.isEmpty()) return emptyList()
        val distances = all(DistanceRecord::class, start, end)
        return sessions.flatMap { s ->
            distances.filter { it.metadata.dataOrigin == s.metadata.dataOrigin && !it.startTime.isBefore(s.startTime) && !it.endTime.isAfter(s.endTime) }
                .map { d -> d.metadata.id to entry(s.startTime, d.metadata, d.distance.inMeters) }
        }.distinctBy { it.first }.map { it.second }
    }

    private fun manual(m: Metadata) = m.recordingMethod == Metadata.RECORDING_METHOD_MANUAL_ENTRY
    private fun entry(at: Instant, m: Metadata, amount: Double) = Entry(at.atZone(zone).toLocalDate().toString(), m.dataOrigin.packageName, amount, manual(m))

    private suspend fun <T : Record> all(type: KClass<T>, start: Instant, end: Instant): List<T> {
        val out = mutableListOf<T>()
        var page: String? = null
        do {
            val r = client.readRecords(ReadRecordsRequest(type, TimeRangeFilter.between(start, end), pageToken = page))
            out += r.records
            page = r.pageToken
        } while (!page.isNullOrEmpty())
        return out
    }

    companion object { const val PROVIDER = "com.google.android.apps.healthdata" }
}
