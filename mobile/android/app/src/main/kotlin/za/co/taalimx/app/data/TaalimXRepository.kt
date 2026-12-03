package za.co.taalimx.app.data

import za.co.taalimx.app.data.api.TaalimXApi
import za.co.taalimx.app.data.api.apiCall
import za.co.taalimx.app.data.model.AddCardRequest
import za.co.taalimx.app.data.model.CheckoutRequest
import za.co.taalimx.app.data.model.CreateClassRequest
import za.co.taalimx.app.data.model.LoginRequest
import za.co.taalimx.app.data.model.NewStudent
import za.co.taalimx.app.data.model.PayPalCaptureRequest
import za.co.taalimx.app.data.model.PayoutDetailsUpdate
import za.co.taalimx.app.data.model.ProfileUpdate
import za.co.taalimx.app.data.model.ReasonBody
import za.co.taalimx.app.data.model.RegisterRequest
import za.co.taalimx.app.data.model.EmailBody
import za.co.taalimx.app.data.model.NotificationPrefsUpdate
import za.co.taalimx.app.data.model.RecurringRequest
import za.co.taalimx.app.data.model.TimeOffRequest
import za.co.taalimx.app.data.model.TimezoneBody
import za.co.taalimx.app.data.model.WeeklyAvailabilityUpdate
import za.co.taalimx.app.data.model.WeeklyWindow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Single entry point for screens; every call returns a [Result] with an ApiException on failure. */
class TaalimXRepository(private val api: TaalimXApi, private val tokens: TokenStore) {

    // ---- Auth ----
    suspend fun login(email: String, password: String) = apiCall {
        api.login(LoginRequest(email.trim(), password, deviceTimezone())).also { remember(it) }
    }

    suspend fun register(request: RegisterRequest) = apiCall {
        api.register(request.copy(timezone = request.timezone ?: deviceTimezone())).also { remember(it) }
    }

    /** Login/register already send it; after a cold start compare against /me once. */
    private var timezoneChecked = false

    suspend fun syncTimezoneOnStart() {
        if (timezoneChecked) return
        timezoneChecked = true
        refreshMe()
    }

    private fun deviceTimezone(): String = java.time.ZoneId.systemDefault().id

    /** Keeps the server's copy of the device timezone current (emails and reminders use it). */
    suspend fun syncTimezone(known: String?) {
        val device = deviceTimezone()
        if (known != device) apiCall { api.updateTimezone(TimezoneBody(device)) }
    }

    private fun remember(auth: za.co.taalimx.app.data.model.AuthResponse) {
        tokens.save(Session(auth.token, auth.user.id, auth.user.email, auth.user.role))
        timezoneChecked = true
        _emailVerified.value = auth.user.emailVerified
    }

    fun logout() {
        tokens.clear()
        _emailVerified.value = null
        timezoneChecked = false
    }

    /** null = unknown yet (refreshed from /me after a cold start). */
    private val _emailVerified = MutableStateFlow<Boolean?>(null)
    val emailVerified: StateFlow<Boolean?> = _emailVerified.asStateFlow()

    suspend fun refreshMe() = apiCall { api.me() }.onSuccess {
        _emailVerified.value = it.user.emailVerified ?: true
        syncTimezone(it.user.timezone)
    }
    suspend fun resendVerification() = apiCall { api.resendVerification() }
    suspend fun forgotPassword(email: String) = apiCall { api.forgotPassword(EmailBody(email.trim())) }
    suspend fun deletionCheck() = apiCall { api.deletionCheck() }
    suspend fun deleteAccount(password: String) =
        apiCall { api.deleteAccount(za.co.taalimx.app.data.model.PasswordBody(password)) }.onSuccess { logout() }

    // ---- Notifications ----
    private val _unread = MutableStateFlow(0)
    val unread: StateFlow<Int> = _unread.asStateFlow()

    suspend fun refreshUnread() = apiCall { api.unreadCount() }.onSuccess { _unread.value = it.unread }
    suspend fun notifications(before: Int? = null) =
        apiCall { api.notifications(before = before) }.onSuccess { if (before == null) _unread.value = it.unread }
    suspend fun markRead(id: Int) = apiCall { api.markRead(id) }.onSuccess { _unread.value = (_unread.value - 1).coerceAtLeast(0) }
    suspend fun markAllRead() = apiCall { api.markAllRead() }.onSuccess { _unread.value = 0 }
    suspend fun notificationPrefs() = apiCall { api.notificationPrefs() }
    suspend fun saveNotificationPrefs(update: NotificationPrefsUpdate) = apiCall { api.saveNotificationPrefs(update) }

    // ---- Parent ----
    suspend fun onboarding() = apiCall { api.onboarding() }
    suspend fun parentProfile() = apiCall { api.parentProfile() }
    suspend fun updateParentProfile(update: ProfileUpdate) = apiCall { api.updateParentProfile(update) }
    suspend fun completeOnboarding() = apiCall { api.completeOnboarding() }
    suspend fun students() = apiCall { api.students() }
    suspend fun addStudent(student: NewStudent) = apiCall { api.addStudent(student) }

    suspend fun searchTeachers(query: String?) = apiCall {
        api.searchTeachers(query?.takeIf { it.isNotBlank() }).teachers
    }
    suspend fun teacher(id: Int) = apiCall { api.teacher(id) }
    suspend fun availability(teacherId: Int, date: String) =
        apiCall { api.availability(teacherId, date, java.time.ZoneId.systemDefault().id) }

    suspend fun bookClass(request: CreateClassRequest) = apiCall { api.bookClass(request) }
    suspend fun parentClasses() = apiCall { api.classes() }
    suspend fun cancelClass(id: Int, reason: String?) = apiCall { api.cancelClass(id, ReasonBody(reason)) }

    /** Only providers that can charge [currency] (PayFast is ZAR-only). */
    suspend fun checkoutProviders(currency: String? = null) = apiCall { api.checkoutProviders(currency) }
    suspend fun checkout(classId: Int, provider: String) = apiCall { api.checkout(CheckoutRequest(classId, provider)) }
    suspend fun capturePayPal(orderId: String) = apiCall { api.capturePayPal(PayPalCaptureRequest(orderId)) }
    suspend fun paymentStatus(classId: Int) = apiCall { api.paymentStatus(classId) }

    suspend fun cardProviders() = apiCall { api.cardProviders() }
    suspend fun paymentMethods() = apiCall { api.paymentMethods() }
    suspend fun addCard(provider: String, returnPath: String) = apiCall { api.addCard(AddCardRequest(provider, returnPath)) }
    suspend fun setDefaultCard(id: Int) = apiCall { api.setDefaultCard(id) }
    suspend fun removeCard(id: Int) = apiCall { api.removeCard(id) }
    suspend fun outstanding() = apiCall { api.outstanding() }
    suspend fun retryCharge(paymentId: Int) = apiCall { api.retryCharge(paymentId) }

    // ---- Classroom ----
    suspend fun joinClass(id: Int) = apiCall { api.joinClass(id) }

    // ---- Teacher ----
    suspend fun teacherClasses() = apiCall { api.teacherClasses() }
    suspend fun completeClass(id: Int) = apiCall { api.completeClass(id) }
    suspend fun wallet() = apiCall { api.wallet() }
    suspend fun payoutDetails() = apiCall { api.payoutDetails() }
    suspend fun savePayoutDetails(update: PayoutDetailsUpdate) = apiCall { api.savePayoutDetails(update) }
    suspend fun teacherOwnProfile() = apiCall { api.teacherOwnProfile() }
    suspend fun teacherAvailability() = apiCall { api.teacherAvailability() }
    suspend fun saveTeacherAvailability(windows: List<WeeklyWindow>, timezone: String?) =
        apiCall { api.saveTeacherAvailability(WeeklyAvailabilityUpdate(windows, timezone)) }
    suspend fun addTimeOff(request: TimeOffRequest) = apiCall { api.addTimeOff(request) }
    suspend fun removeTimeOff(id: Int) = apiCall { api.removeTimeOff(id) }

    // ---- Weekly lessons ----
    suspend fun bookWeekly(request: RecurringRequest) = apiCall { api.bookWeekly(request) }
    suspend fun weeklyLessons() = apiCall { api.weeklyLessons() }
    suspend fun stopWeekly(id: Int) = apiCall { api.stopWeekly(id, ReasonBody(null)) }
    suspend fun pauseWeekly(id: Int, pause: Boolean) = apiCall { api.setWeeklyState(id, if (pause) "pause" else "resume") }
}
