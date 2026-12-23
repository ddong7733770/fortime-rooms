package kr.fortime.rooms

/** 건강 앱에 적힌 기록 한 줄. app은 그 기록을 남긴 앱 이름입니다 */
data class Entry(val day: String, val app: String, val amount: Double, val manual: Boolean)

/**
 * 날짜별 합계를 고릅니다.
 * 1. 사람이 손으로 적은 기록은 뺍니다.
 * 2. 삼성 헬스와 구글처럼 여러 앱이 같은 걸음을 각각 적을 수 있으므로, 앱끼리 더하지 않고 하루마다 가장 큰 앱 하나만 씁니다.
 */
fun pick(entries: List<Entry>): Map<String, Long> =
    entries.filter { !it.manual && it.amount > 0 && it.amount.isFinite() }
        .groupBy { it.day }
        .mapValues { (_, list) -> list.groupBy { it.app }.values.maxOf { same -> same.sumOf { it.amount } }.toLong() }
