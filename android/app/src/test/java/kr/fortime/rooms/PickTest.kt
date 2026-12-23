package kr.fortime.rooms

import org.junit.Assert.assertEquals
import org.junit.Test

class PickTest {
    @Test fun `여러 앱이 적은 같은 걸음은 한 번만 센다`() = assertEquals(mapOf("2026-12-23" to 5100L), pick(listOf(Entry("2026-12-23", "samsung", 3000.0, false), Entry("2026-12-23", "samsung", 2100.9, false), Entry("2026-12-23", "google", 4900.0, false))))
    @Test fun `손으로 적은 기록은 뺀다`() = assertEquals(mapOf("2026-12-23" to 1000L), pick(listOf(Entry("2026-12-23", "samsung", 1000.0, false), Entry("2026-12-23", "samsung", 9000.0, true))))
    @Test fun `날짜마다 따로 센다`() = assertEquals(mapOf("2026-12-22" to 10L, "2026-12-23" to 20L), pick(listOf(Entry("2026-12-22", "a", 10.0, false), Entry("2026-12-23", "b", 20.0, false))))
    @Test fun `기록이 없으면 비어 있다`() = assertEquals(emptyMap<String, Long>(), pick(emptyList()))
}
