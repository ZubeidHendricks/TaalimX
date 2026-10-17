package za.co.taalimx.app.util

import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Currency
import java.util.Locale

/**
 * Formats an amount in its own currency with the device locale: "$25.00", "R 150,00", "E£400.00".
 * Every price, earning and payout carries a `currency` (ISO 4217) from the API.
 */
fun formatMoney(amount: Double?, currency: String?): String {
    if (amount == null) return "—"
    val code = currency?.trim()?.uppercase()?.takeIf { it.length == 3 } ?: return "%.2f".format(Locale.getDefault(), amount)
    return runCatching {
        NumberFormat.getCurrencyInstance(Locale.getDefault()).apply { this.currency = Currency.getInstance(code) }.format(amount)
    }.getOrElse { "$code ${"%.2f".format(Locale.getDefault(), amount)}" }
}

/** The device's timezone; every instant from the API (UTC) is shown in it. */
val deviceZone: ZoneId get() = ZoneId.systemDefault()

/** Short name of the device zone for labels next to chosen times, e.g. "AEDT" or "GMT+02:00". */
fun zoneShortName(zone: ZoneId = deviceZone): String =
    zone.getDisplayName(TextStyle.SHORT, Locale.getDefault())

/** "Australia/Sydney" → "Sydney (AEDT)" for timezone pickers and captions. */
fun zoneLabel(id: String?): String {
    val zone = id?.let { runCatching { ZoneId.of(it) }.getOrNull() } ?: return id.orEmpty()
    val city = zone.id.substringAfterLast('/').replace('_', ' ')
    return "$city (${zoneShortName(zone)})"
}

private val dateTimeFormat = DateTimeFormatter.ofPattern("EEE d MMM, HH:mm", Locale.getDefault())
private val dateFormat = DateTimeFormatter.ofPattern("EEE d MMM yyyy", Locale.getDefault())
private val shortDateFormat = DateTimeFormatter.ofPattern("EEE d MMM", Locale.getDefault())
private val timeFormat = DateTimeFormatter.ofPattern("HH:mm", Locale.getDefault())

fun parseInstant(iso: String?): Instant? = iso?.let { runCatching { Instant.parse(it) }.getOrNull() }

fun formatDateTime(iso: String?): String =
    parseInstant(iso)?.let { ZonedDateTime.ofInstant(it, deviceZone).format(dateTimeFormat) } ?: "—"

fun formatTime(iso: String?): String =
    parseInstant(iso)?.let { ZonedDateTime.ofInstant(it, deviceZone).format(timeFormat) } ?: ""

fun formatDate(date: LocalDate): String = date.format(dateFormat)

fun formatShortDate(date: LocalDate): String = date.format(shortDateFormat)

/** "Wednesdays at 03:00" in the device zone, from a lesson instant. */
fun formatWeekly(iso: String?): String? = parseInstant(iso)?.let {
    val local = ZonedDateTime.ofInstant(it, deviceZone)
    "${local.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.getDefault())}s at ${local.format(timeFormat)}"
}

fun today(): LocalDate = LocalDate.now(deviceZone)

/** Classroom opens 15 min before start and closes 30 min after the end (server enforces this too). */
fun isInJoinWindow(startIso: String, endIso: String, now: Instant = Instant.now()): Boolean {
    val start = parseInstant(startIso) ?: return false
    val end = parseInstant(endIso) ?: return false
    return now >= start.minusSeconds(15 * 60) && now <= end.plusSeconds(30 * 60)
}

fun hasStarted(startIso: String, now: Instant = Instant.now()): Boolean =
    parseInstant(startIso)?.let { now >= it } ?: false

val WEEKDAY_NAMES = listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
