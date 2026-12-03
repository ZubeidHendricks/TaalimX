package za.co.taalimx.app.data.api

import kotlinx.serialization.json.JsonElement
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query
import za.co.taalimx.app.data.model.*
import za.co.taalimx.app.data.model.AddCardRequest
import za.co.taalimx.app.data.model.AddCardResponse
import za.co.taalimx.app.data.model.AuthResponse
import za.co.taalimx.app.data.model.Availability
import za.co.taalimx.app.data.model.CheckoutRequest
import za.co.taalimx.app.data.model.CheckoutResponse
import za.co.taalimx.app.data.model.ClassItem
import za.co.taalimx.app.data.model.CompleteResponse
import za.co.taalimx.app.data.model.CreateClassRequest
import za.co.taalimx.app.data.model.JoinResponse
import za.co.taalimx.app.data.model.LoginRequest
import za.co.taalimx.app.data.model.MessageResponse
import za.co.taalimx.app.data.model.NewStudent
import za.co.taalimx.app.data.model.Onboarding
import za.co.taalimx.app.data.model.Outstanding
import za.co.taalimx.app.data.model.ParentProfile
import za.co.taalimx.app.data.model.PayPalCaptureRequest
import za.co.taalimx.app.data.model.PaymentMethod
import za.co.taalimx.app.data.model.PaymentStatus
import za.co.taalimx.app.data.model.PayoutDetails
import za.co.taalimx.app.data.model.PayoutDetailsUpdate
import za.co.taalimx.app.data.model.ProfileUpdate
import za.co.taalimx.app.data.model.Provider
import za.co.taalimx.app.data.model.ReasonBody
import za.co.taalimx.app.data.model.RegisterRequest
import za.co.taalimx.app.data.model.StatusResponse
import za.co.taalimx.app.data.model.Student
import za.co.taalimx.app.data.model.TeacherProfile
import za.co.taalimx.app.data.model.TeacherSearchResponse
import za.co.taalimx.app.data.model.Wallet

/** TaalimX REST API — see docs/api-contract.md. */
interface TaalimXApi {
    // Auth
    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): AuthResponse

    @POST("api/auth/register")
    suspend fun register(@Body body: RegisterRequest): AuthResponse

    // Parent onboarding & profile
    @GET("api/parents/onboarding")
    suspend fun onboarding(): Onboarding

    @GET("api/parents/profile")
    suspend fun parentProfile(): ParentProfile

    @PUT("api/parents/profile")
    suspend fun updateParentProfile(@Body body: ProfileUpdate): JsonElement

    @POST("api/parents/onboarding/complete")
    suspend fun completeOnboarding(): JsonElement

    @GET("api/students")
    suspend fun students(): List<Student>

    @POST("api/students")
    suspend fun addStudent(@Body body: NewStudent): Student

    // Teachers (search)
    @GET("api/search/teachers")
    suspend fun searchTeachers(
        @Query("search") search: String? = null,
        @Query("limit") limit: Int = 50,
    ): TeacherSearchResponse

    @GET("api/search/teachers/{id}")
    suspend fun teacher(@Path("id") id: Int): TeacherProfile

    @GET("api/search/teachers/{id}/availability")
    suspend fun availability(
        @Path("id") id: Int,
        @Query("date") date: String,
        @Query("tz") tz: String,
    ): Availability

    // Classes
    @POST("api/classes")
    suspend fun bookClass(@Body body: CreateClassRequest): ClassItem

    @GET("api/classes")
    suspend fun classes(@Query("status") status: String? = null): List<ClassItem>

    @POST("api/classes/{id}/cancel")
    suspend fun cancelClass(@Path("id") id: Int, @Body body: ReasonBody): ClassItem

    @POST("api/classes/{id}/complete")
    suspend fun completeClass(@Path("id") id: Int): CompleteResponse

    @POST("api/classes/{id}/join")
    suspend fun joinClass(@Path("id") id: Int): JoinResponse

    // Prepay checkout
    @GET("api/checkout/providers")
    suspend fun checkoutProviders(@Query("currency") currency: String? = null): List<Provider>

    @POST("api/checkout")
    suspend fun checkout(@Body body: CheckoutRequest): CheckoutResponse

    @POST("api/checkout/paypal/capture")
    suspend fun capturePayPal(@Body body: PayPalCaptureRequest): StatusResponse

    @GET("api/checkout/status/{classId}")
    suspend fun paymentStatus(@Path("classId") classId: Int): PaymentStatus

    // Card on file
    @GET("api/payment-methods/providers")
    suspend fun cardProviders(): List<Provider>

    @GET("api/payment-methods")
    suspend fun paymentMethods(): List<PaymentMethod>

    @POST("api/payment-methods")
    suspend fun addCard(@Body body: AddCardRequest): AddCardResponse

    @POST("api/payment-methods/{id}/default")
    suspend fun setDefaultCard(@Path("id") id: Int): PaymentMethod

    @DELETE("api/payment-methods/{id}")
    suspend fun removeCard(@Path("id") id: Int): JsonElement

    @GET("api/payment-methods/outstanding")
    suspend fun outstanding(): Outstanding

    @POST("api/payment-methods/outstanding/{paymentId}/retry")
    suspend fun retryCharge(@Path("paymentId") paymentId: Int): StatusResponse

    // Teacher
    @GET("api/teachers/classes")
    suspend fun teacherClasses(@Query("status") status: String? = null): List<ClassItem>

    @GET("api/teachers/wallet")
    suspend fun wallet(): Wallet

    @GET("api/teachers/payout-details")
    suspend fun payoutDetails(): PayoutDetails

    @PUT("api/teachers/payout-details")
    suspend fun savePayoutDetails(@Body body: PayoutDetailsUpdate): MessageResponse

    @GET("api/teachers/profile")
    suspend fun teacherOwnProfile(): TeacherOwnProfile

    @GET("api/teachers/availability")
    suspend fun teacherAvailability(): TeacherAvailability

    @PUT("api/teachers/availability")
    suspend fun saveTeacherAvailability(@Body body: WeeklyAvailabilityUpdate): TeacherAvailability

    @POST("api/teachers/time-off")
    suspend fun addTimeOff(@Body body: TimeOffRequest): TimeOff

    @DELETE("api/teachers/time-off/{id}")
    suspend fun removeTimeOff(@Path("id") id: Int): JsonElement

    // Accounts
    @GET("api/auth/me")
    suspend fun me(): MeResponse

    @PUT("api/auth/timezone")
    suspend fun updateTimezone(@Body body: TimezoneBody): JsonElement

    @POST("api/auth/forgot-password")
    suspend fun forgotPassword(@Body body: EmailBody): MessageResponse

    @POST("api/auth/resend-verification")
    suspend fun resendVerification(): JsonElement

    @GET("api/auth/delete-account")
    suspend fun deletionCheck(): za.co.taalimx.app.data.model.DeletionCheck

    @POST("api/auth/delete-account")
    suspend fun deleteAccount(@Body body: za.co.taalimx.app.data.model.PasswordBody): MessageResponse

    // Notifications
    @GET("api/notifications")
    suspend fun notifications(@Query("limit") limit: Int = 30, @Query("before") before: Int? = null): NotificationsPage

    @GET("api/notifications/unread-count")
    suspend fun unreadCount(): UnreadCount

    @POST("api/notifications/{id}/read")
    suspend fun markRead(@Path("id") id: Int): JsonElement

    @POST("api/notifications/read-all")
    suspend fun markAllRead(): JsonElement

    @GET("api/notifications/preferences")
    suspend fun notificationPrefs(): NotificationPrefs

    @PUT("api/notifications/preferences")
    suspend fun saveNotificationPrefs(@Body body: NotificationPrefsUpdate): NotificationPrefs

    // Weekly lessons
    @POST("api/classes/recurring")
    suspend fun bookWeekly(@Body body: RecurringRequest): RecurringResponse

    @GET("api/classes/recurring")
    suspend fun weeklyLessons(): List<Series>

    @POST("api/classes/recurring/{id}/cancel")
    suspend fun stopWeekly(@Path("id") id: Int, @Body body: ReasonBody): CancelSeriesResponse

    @POST("api/classes/recurring/{id}/{action}")
    suspend fun setWeeklyState(@Path("id") id: Int, @Path("action") action: String): JsonElement
}
