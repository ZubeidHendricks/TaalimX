package za.co.taalimx.app.data.model

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.nullable
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull

/**
 * Postgres DECIMAL and COUNT(*) values arrive as JSON strings ("180.00", "5"),
 * other numbers as JSON numbers. These serializers accept either.
 */
@OptIn(ExperimentalSerializationApi::class)
object FlexDouble : KSerializer<Double?> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FlexDouble", PrimitiveKind.DOUBLE).nullable

    override fun deserialize(decoder: Decoder): Double? {
        val json = decoder as? JsonDecoder ?: return decoder.decodeDouble()
        val element = json.decodeJsonElement()
        if (element is JsonNull || element !is JsonPrimitive) return null
        return element.doubleOrNull ?: element.content.toDoubleOrNull()
    }

    override fun serialize(encoder: Encoder, value: Double?) {
        if (value == null) encoder.encodeNull() else encoder.encodeDouble(value)
    }
}

@OptIn(ExperimentalSerializationApi::class)
object FlexInt : KSerializer<Int?> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FlexInt", PrimitiveKind.INT).nullable

    override fun deserialize(decoder: Decoder): Int? = FlexDouble.deserialize(decoder)?.toInt()

    override fun serialize(encoder: Encoder, value: Int?) {
        if (value == null) encoder.encodeNull() else encoder.encodeInt(value)
    }
}

// ---------- Auth ----------

@Serializable
data class User(
    val id: Int,
    val email: String,
    val role: String,
    val emailVerified: Boolean? = null,
    val timezone: String? = null,
)

@Serializable
data class AuthResponse(val user: User, val token: String)

@Serializable
data class LoginRequest(val email: String, val password: String, val timezone: String? = null)

@Serializable
data class RegisterRequest(
    val email: String,
    val password: String,
    val role: String,
    val firstName: String,
    val lastName: String,
    val phoneNumber: String,
    val timezone: String? = null,
)

@Serializable
data class TimezoneBody(val timezone: String)

@Serializable
data class ApiErrorBody(val error: String? = null, val code: String? = null)

// ---------- Parent ----------

@Serializable
data class OnboardingSteps(
    val profile: Boolean = false,
    val children: Boolean = false,
    val paymentMethod: Boolean = false,
)

@Serializable
data class Onboarding(
    val completed: Boolean,
    val steps: OnboardingSteps = OnboardingSteps(),
    val studentCount: Int = 0,
)

@Serializable
data class ParentProfile(
    val id: Int,
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
    @SerialName("phone_number") val phoneNumber: String? = null,
    val address: String? = null,
)

@Serializable
data class ProfileUpdate(
    val firstName: String,
    val lastName: String,
    val phoneNumber: String,
    val address: String = "",
)

@Serializable
data class Student(
    val id: Int,
    @SerialName("first_name") val firstName: String,
    @SerialName("last_name") val lastName: String,
    @SerialName("date_of_birth") val dateOfBirth: String? = null,
    val grade: String? = null,
    @SerialName("school_name") val schoolName: String? = null,
    @SerialName("arabic_recitation_level") val level: String? = null,
) {
    val fullName get() = "$firstName $lastName"
}

@Serializable
data class NewStudent(
    val firstName: String,
    val lastName: String,
    val dateOfBirth: String,
    val schoolName: String = "",
    val grade: String = "",
    val arabicRecitationLevel: String,
)

// ---------- Teachers ----------

@Serializable
data class Qualification(
    val institution: String? = null,
    val qualification: String? = null,
    @SerialName("year_completed") @Serializable(with = FlexInt::class) val yearCompleted: Int? = null,
)

@Serializable
data class TeacherSummary(
    val id: Int,
    @SerialName("first_name") val firstName: String,
    @SerialName("last_name") val lastName: String,
    val subjects: List<String>? = null,
    val bio: String? = null,
    @SerialName("hourly_rate") @Serializable(with = FlexDouble::class) val price: Double? = null,
    @SerialName("lesson_duration_minutes") @Serializable(with = FlexInt::class) val durationMinutes: Int? = null,
    @Serializable(with = FlexDouble::class) val rating: Double? = null,
    @SerialName("total_classes") @Serializable(with = FlexInt::class) val totalClasses: Int? = null,
    val qualifications: List<Qualification>? = null,
    val currency: String? = null,
    val timezone: String? = null,
) {
    val fullName get() = "$firstName $lastName"
}

@Serializable
data class TeacherSearchResponse(val teachers: List<TeacherSummary> = emptyList())

@Serializable
data class TeacherProfile(
    val id: Int,
    @SerialName("first_name") val firstName: String,
    @SerialName("last_name") val lastName: String,
    val bio: String? = null,
    @SerialName("lesson_price") @Serializable(with = FlexDouble::class) val lessonPrice: Double? = null,
    @SerialName("hourly_rate") @Serializable(with = FlexDouble::class) val hourlyRate: Double? = null,
    @SerialName("lesson_duration_minutes") @Serializable(with = FlexInt::class) val durationMinutes: Int? = null,
    val qualifications: List<Qualification>? = null,
    val subjects: List<String>? = null,
    @SerialName("total_classes") @Serializable(with = FlexInt::class) val totalClasses: Int? = null,
    @SerialName("average_rating") @Serializable(with = FlexDouble::class) val averageRating: Double? = null,
    val currency: String? = null,
    val timezone: String? = null,
) {
    val fullName get() = "$firstName $lastName"
    val price get() = lessonPrice ?: hourlyRate
}

/** `label` is the viewer's wall-clock time (we always send `tz`), `teacherLabel` the teacher's. */
@Serializable
data class Slot(val start: String, val end: String, val label: String? = null, val teacherLabel: String? = null)

@Serializable
data class HoursWindow(val start: String, val end: String)

/** Slots for the viewer's day `date` (requested with `tz` = device zone). `timezone` is the teacher's. */
@Serializable
data class Availability(
    val date: String? = null,
    val timezone: String? = null,
    val viewerTimezone: String? = null,
    val durationMinutes: Int? = null,
    val windows: List<HoursWindow> = emptyList(),
    val slots: List<Slot> = emptyList(),
    val availableSlots: List<Slot> = emptyList(),
)

// ---------- Classes ----------

@Serializable
data class SavedCardBrief(val brand: String? = null, val last4: String? = null)

@Serializable
data class ClassItem(
    val id: Int,
    val subject: String,
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String,
    val status: String,
    @SerialName("price_per_lesson") @Serializable(with = FlexDouble::class) val price: Double? = null,
    val currency: String? = null,
    @SerialName("billing_mode") val billingMode: String? = null,
    @SerialName("delivery_mode") val deliveryMode: String? = null,
    @SerialName("teacher_first_name") val teacherFirstName: String? = null,
    @SerialName("teacher_last_name") val teacherLastName: String? = null,
    @SerialName("student_first_name") val studentFirstName: String? = null,
    @SerialName("student_last_name") val studentLastName: String? = null,
    @SerialName("parent_first_name") val parentFirstName: String? = null,
    @SerialName("parent_last_name") val parentLastName: String? = null,
    // only on POST /api/classes
    val paymentRequired: Boolean? = null,
    val savedCard: SavedCardBrief? = null,
    val refundDue: Boolean? = null,
) {
    val teacherName get() = listOfNotNull(teacherFirstName, teacherLastName).joinToString(" ")
    val studentName get() = listOfNotNull(studentFirstName, studentLastName).joinToString(" ")
    val isOnline get() = deliveryMode != "in_person"
}

@Serializable
data class CreateClassRequest(
    val teacherId: Int,
    val studentId: Int,
    val subject: String,
    val startTime: String,
    val endTime: String,
    val payment: String? = null,
    val deliveryMode: String = "online",
)

@Serializable
data class ReasonBody(val reason: String? = null)

@Serializable
data class Earning(
    @SerialName("net_amount") @Serializable(with = FlexDouble::class) val netAmount: Double? = null,
    val status: String? = null,
    val currency: String? = null,
)

@Serializable
data class ChargeResult(val status: String, val error: String? = null)

@Serializable
data class CompleteResponse(
    val id: Int,
    val status: String,
    @SerialName("billing_mode") val billingMode: String? = null,
    val earning: Earning? = null,
    val charge: ChargeResult? = null,
    val payout: JsonElement? = null,
)

// ---------- Payments ----------

@Serializable
data class Provider(val id: String, val label: String)

@Serializable
data class CheckoutRequest(val classId: Int, val provider: String)

/** Shared by prepay and save-card flows: either open [url] or POST [fields] to [action]. */
@Serializable
data class CheckoutDescriptor(
    val type: String,
    val url: String? = null,
    val action: String? = null,
    val fields: Map<String, String>? = null,
)

@Serializable
data class CheckoutResponse(
    val paymentId: Int? = null,
    @Serializable(with = FlexDouble::class) val amount: Double? = null,
    val currency: String? = null,
    val provider: String? = null,
    val checkout: CheckoutDescriptor,
)

@Serializable
data class PaymentStatus(
    val status: String,
    @SerialName("class_status") val classStatus: String? = null,
    @Serializable(with = FlexDouble::class) val amount: Double? = null,
    val currency: String? = null,
    @SerialName("payment_method") val paymentMethod: String? = null,
)

@Serializable
data class PayPalCaptureRequest(val orderId: String)

@Serializable
data class StatusResponse(val status: String? = null, val error: String? = null)

@Serializable
data class PaymentMethod(
    val id: Int,
    val provider: String,
    val brand: String? = null,
    val last4: String? = null,
    val expMonth: Int? = null,
    val expYear: Int? = null,
    val isDefault: Boolean = false,
    val status: String = "active",
)

@Serializable
data class AddCardRequest(val provider: String, val returnPath: String = "/parent/payment-methods")

@Serializable
data class AddCardResponse(val paymentMethodId: Int, val checkout: CheckoutDescriptor)

@Serializable
data class OutstandingItem(
    @SerialName("payment_id") val paymentId: Int,
    @Serializable(with = FlexDouble::class) val amount: Double? = null,
    val currency: String? = null,
    @SerialName("class_id") val classId: Int,
    val subject: String? = null,
    @SerialName("start_time") val startTime: String? = null,
    @SerialName("teacher_name") val teacherName: String? = null,
    @SerialName("last_charge_error") val lastChargeError: String? = null,
)

@Serializable
data class CurrencyTotal(val currency: String, @Serializable(with = FlexDouble::class) val total: Double? = null)

@Serializable
data class Outstanding(
    val items: List<OutstandingItem> = emptyList(),
    @Serializable(with = FlexDouble::class) val total: Double? = null,
    val currency: String? = null,
    val totals: List<CurrencyTotal> = emptyList(),
)

// ---------- Classroom ----------

@Serializable
data class JoinClass(
    val id: Int,
    val subject: String,
    val startTime: String,
    val endTime: String,
    val teacherName: String,
    val studentName: String,
)

@Serializable
data class JoinResponse(
    val url: String,
    val token: String,
    val room: String,
    val role: String,
    val displayName: String,
    @SerialName("class") val classInfo: JoinClass,
    val closesAt: String? = null,
)

// ---------- Teacher ----------

@Serializable
data class WalletTotals(
    @Serializable(with = FlexDouble::class) val held: Double? = null,
    @Serializable(with = FlexDouble::class) val available: Double? = null,
    @SerialName("in_payout") @Serializable(with = FlexDouble::class) val inPayout: Double? = null,
    @SerialName("paid_out") @Serializable(with = FlexDouble::class) val paidOut: Double? = null,
)

/** Balances in a currency the teacher no longer prices in. */
@Serializable
data class CurrencyBalance(
    val currency: String,
    @Serializable(with = FlexDouble::class) val held: Double? = null,
    @Serializable(with = FlexDouble::class) val available: Double? = null,
    @SerialName("in_payout") @Serializable(with = FlexDouble::class) val inPayout: Double? = null,
    @SerialName("paid_out") @Serializable(with = FlexDouble::class) val paidOut: Double? = null,
)

@Serializable
data class EarningRow(
    val id: Int,
    @SerialName("class_id") val classId: Int,
    val currency: String? = null,
    @SerialName("gross_amount") @Serializable(with = FlexDouble::class) val gross: Double? = null,
    @SerialName("commission_amount") @Serializable(with = FlexDouble::class) val commission: Double? = null,
    @SerialName("net_amount") @Serializable(with = FlexDouble::class) val net: Double? = null,
    val status: String,
    val subject: String? = null,
    @SerialName("start_time") val startTime: String? = null,
    @SerialName("student_name") val studentName: String? = null,
)

@Serializable
data class PayoutRow(
    val id: Int,
    @Serializable(with = FlexDouble::class) val amount: Double? = null,
    val currency: String? = null,
    val method: String,
    val status: String,
    val reference: String? = null,
    @SerialName("processed_at") val processedAt: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class Wallet(
    /** Currency of [totals]: the teacher's current pricing currency. */
    val currency: String? = null,
    val totals: WalletTotals = WalletTotals(),
    val otherCurrencies: List<CurrencyBalance> = emptyList(),
    val earnings: List<EarningRow> = emptyList(),
    val payouts: List<PayoutRow> = emptyList(),
    val payoutMethod: String? = null,
    val hasBankDetails: Boolean = false,
)

@Serializable
data class PayoutDetails(
    val bankCountry: String? = null,
    val bankName: String? = null,
    val accountHolder: String? = null,
    val accountNumberMasked: String? = null,
    val branchCode: String? = null,
    val accountType: String? = null,
    val swift: String? = null,
    val stripeConnected: Boolean? = null,
    val stripePayoutsEnabled: Boolean? = null,
)

@Serializable
data class PayoutDetailsUpdate(
    val bankCountry: String,
    val bankName: String,
    val accountHolder: String,
    /** Digits or an IBAN. */
    val accountNumber: String,
    /** Required for ZA only. */
    val branchCode: String? = null,
    val accountType: String? = null,
    val swift: String? = null,
)

@Serializable
data class MessageResponse(val message: String? = null)

// ---------- Accounts ----------

@Serializable
data class MeResponse(val user: User)

@Serializable
data class EmailBody(val email: String)

// ---------- Notifications ----------

@Serializable
data class NotificationItem(
    val id: Int,
    val type: String,
    val title: String,
    val body: String,
    val link: String? = null,
    val createdAt: String? = null,
    val readAt: String? = null,
)

@Serializable
data class NotificationsPage(
    val items: List<NotificationItem> = emptyList(),
    val unread: Int = 0,
    val nextBefore: Int? = null,
)

@Serializable
data class UnreadCount(val unread: Int = 0)

@Serializable
data class NotificationPrefs(
    val emailEnabled: Boolean = true,
    val whatsappEnabled: Boolean = false,
    val whatsappNumber: String? = null,
    val remindersEnabled: Boolean = true,
    val whatsappAvailable: Boolean = false,
)

@Serializable
data class NotificationPrefsUpdate(
    val emailEnabled: Boolean? = null,
    val whatsappEnabled: Boolean? = null,
    val whatsappNumber: String? = null,
    val remindersEnabled: Boolean? = null,
)

// ---------- Teacher availability (wall-clock "HH:MM" in the teacher's timezone) ----------

@Serializable
data class WeeklyWindow(val weekday: Int, val start: String, val end: String)

@Serializable
data class TimeOff(
    val id: Int,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("ends_at") val endsAt: String,
    val reason: String? = null,
)

@Serializable
data class TeacherAvailability(
    val timezone: String? = null,
    val usingDefault: Boolean = true,
    val windows: List<WeeklyWindow> = emptyList(),
    val timeOff: List<TimeOff> = emptyList(),
)

@Serializable
data class WeeklyAvailabilityUpdate(val windows: List<WeeklyWindow>, val timezone: String? = null)

@Serializable
data class TimeOffRequest(val startsAt: String, val endsAt: String, val reason: String? = null)

@Serializable
data class TeacherOwnProfile(
    @SerialName("lesson_price") @Serializable(with = FlexDouble::class) val lessonPrice: Double? = null,
    val bio: String? = null,
    val currency: String? = null,
    val timezone: String? = null,
)

// ---------- Weekly lessons ----------

@Serializable
data class RecurringRequest(
    val teacherId: Int,
    val studentId: Int,
    val subject: String,
    val startTime: String,
    val deliveryMode: String = "online",
    val weeks: Int? = null,
)

@Serializable
data class SkippedDate(val date: String, val reason: String? = null)

@Serializable
data class RecurringResponse(val created: Int = 0, val skipped: List<SkippedDate> = emptyList())

@Serializable
data class Series(
    val id: Int,
    val subject: String,
    val weekday: Int,
    @SerialName("start_time_local") val startTimeLocal: String? = null,
    @SerialName("duration_minutes") @Serializable(with = FlexInt::class) val durationMinutes: Int? = null,
    val status: String,
    @SerialName("teacher_name") val teacherName: String? = null,
    @SerialName("student_name") val studentName: String? = null,
    @SerialName("next_class_at") val nextClassAt: String? = null,
    /** First lesson instant; render this when nothing is upcoming. */
    @SerialName("anchor_start") val anchorStart: String? = null,
    val timezone: String? = null,
    val currency: String? = null,
    @SerialName("upcoming_count") @Serializable(with = FlexInt::class) val upcomingCount: Int? = null,
    @SerialName("ends_on") val endsOn: String? = null,
)

@Serializable
data class CancelSeriesResponse(val cancelledClasses: Int = 0)

@Serializable
data class DeletionCheck(val canDelete: Boolean, val reason: String? = null)

@Serializable
data class PasswordBody(val password: String)
