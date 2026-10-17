package za.co.taalimx.app.ui.parent

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import za.co.taalimx.app.data.TaalimXRepository
import za.co.taalimx.app.data.api.ApiException
import za.co.taalimx.app.data.model.ClassItem
import za.co.taalimx.app.data.model.CreateClassRequest
import za.co.taalimx.app.data.model.NewStudent
import za.co.taalimx.app.data.model.Outstanding
import za.co.taalimx.app.data.model.PaymentMethod
import za.co.taalimx.app.data.model.ProfileUpdate
import za.co.taalimx.app.data.model.RecurringRequest
import za.co.taalimx.app.data.model.Slot
import za.co.taalimx.app.data.model.Student
import za.co.taalimx.app.data.model.TeacherProfile
import za.co.taalimx.app.data.model.TeacherSummary
import za.co.taalimx.app.ui.common.LoadState
import za.co.taalimx.app.ui.common.toLoadState
import java.time.LocalDate

// ---------- Onboarding ----------

data class OnboardingUi(
    val loading: Boolean = true,
    val step: Int = 0, // 0 profile, 1 children, 2 card, 3 finish
    val firstName: String = "",
    val lastName: String = "",
    val phone: String = "",
    val address: String = "",
    val children: List<Student> = emptyList(),
    val cards: List<PaymentMethod> = emptyList(),
    val busy: Boolean = false,
    val error: String? = null,
    val done: Boolean = false,
)

class OnboardingViewModel(private val repo: TaalimXRepository) : ViewModel() {
    private val _ui = MutableStateFlow(OnboardingUi())
    val ui: StateFlow<OnboardingUi> = _ui.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _ui.update { it.copy(loading = true, error = null) }
        val profile = repo.parentProfile().getOrNull()
        val children = repo.students().getOrDefault(emptyList())
        val cards = repo.paymentMethods().getOrDefault(emptyList())
        _ui.update {
            it.copy(
                loading = false,
                firstName = profile?.firstName.orEmpty(),
                lastName = profile?.lastName.orEmpty(),
                phone = profile?.phoneNumber.orEmpty(),
                address = profile?.address.orEmpty(),
                children = children,
                cards = cards,
            )
        }
    }

    fun edit(transform: (OnboardingUi) -> OnboardingUi) = _ui.update(transform)
    fun goTo(step: Int) = _ui.update { it.copy(step = step, error = null) }

    fun saveProfile() = viewModelScope.launch {
        val s = _ui.value
        _ui.update { it.copy(busy = true, error = null) }
        repo.updateParentProfile(ProfileUpdate(s.firstName.trim(), s.lastName.trim(), s.phone.trim(), s.address.trim()))
            .onSuccess { _ui.update { it.copy(busy = false, step = 1) } }
            .onFailure { e -> _ui.update { it.copy(busy = false, error = e.message) } }
    }

    fun addChild(child: NewStudent, onAdded: () -> Unit) = viewModelScope.launch {
        _ui.update { it.copy(busy = true, error = null) }
        repo.addStudent(child)
            .onSuccess { added ->
                _ui.update { it.copy(busy = false, children = it.children + added) }
                onAdded()
            }
            .onFailure { e -> _ui.update { it.copy(busy = false, error = e.message) } }
    }

    /** Provider confirms the card by webhook, so poll the list briefly after returning. */
    fun refreshCards() = viewModelScope.launch {
        repeat(6) {
            val cards = repo.paymentMethods().getOrDefault(emptyList())
            _ui.update { it.copy(cards = cards) }
            if (cards.isNotEmpty()) return@launch
            delay(2000)
        }
    }

    fun finish() = viewModelScope.launch {
        _ui.update { it.copy(busy = true, error = null) }
        repo.completeOnboarding()
            .onSuccess { _ui.update { it.copy(busy = false, done = true) } }
            .onFailure { e -> _ui.update { it.copy(busy = false, error = e.message) } }
    }
}

// ---------- Teachers ----------

class TeachersViewModel(private val repo: TaalimXRepository) : ViewModel() {
    private val _state = MutableStateFlow<LoadState<List<TeacherSummary>>>(LoadState.Loading)
    val state: StateFlow<LoadState<List<TeacherSummary>>> = _state.asStateFlow()
    val query = MutableStateFlow("")

    init { search() }

    fun search() = viewModelScope.launch {
        _state.value = LoadState.Loading
        _state.value = repo.searchTeachers(query.value).toLoadState()
    }
}

class TeacherDetailViewModel(private val repo: TaalimXRepository, private val teacherId: Int) : ViewModel() {
    private val _state = MutableStateFlow<LoadState<TeacherProfile>>(LoadState.Loading)
    val state: StateFlow<LoadState<TeacherProfile>> = _state.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _state.value = LoadState.Loading
        _state.value = repo.teacher(teacherId).toLoadState()
    }
}

// ---------- Booking ----------

data class BookUi(
    val loading: Boolean = true,
    val loadError: String? = null,
    val teacher: TeacherProfile? = null,
    val students: List<Student> = emptyList(),
    val defaultCard: PaymentMethod? = null,
    val studentId: Int? = null,
    val subject: String? = null,
    /** The viewer's (device) day; slots are requested with `tz` so they fall on this day. */
    val date: LocalDate = za.co.taalimx.app.util.today().plusDays(1),
    val slots: List<Slot> = emptyList(),
    val slotsLoading: Boolean = false,
    val slot: Slot? = null,
    val online: Boolean = true,
    val payAfterWithCard: Boolean = true,
    val submitting: Boolean = false,
    val error: String? = null,
    val outstandingBlock: Boolean = false,
    /** Book the same time every week on the saved card. */
    val repeatWeekly: Boolean = false,
    /** Staged progress label while booking ("Reserving your slot…"). */
    val stage: String? = null,
    /** Set once booked: prepay needs a checkout, card-on-file is done. */
    val booked: ClassItem? = null,
    val bookedWeekly: za.co.taalimx.app.data.model.RecurringResponse? = null,
)

class BookClassViewModel(private val repo: TaalimXRepository, private val teacherId: Int) : ViewModel() {
    private val _ui = MutableStateFlow(BookUi())
    val ui: StateFlow<BookUi> = _ui.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _ui.update { it.copy(loading = true, loadError = null) }
        val teacher = repo.teacher(teacherId)
        val students = repo.students()
        val cards = repo.paymentMethods().getOrDefault(emptyList())
        if (teacher.isFailure || students.isFailure) {
            _ui.update {
                it.copy(loading = false, loadError = (teacher.exceptionOrNull() ?: students.exceptionOrNull())?.message)
            }
            return@launch
        }
        val t = teacher.getOrThrow()
        val kids = students.getOrThrow()
        _ui.update {
            it.copy(
                loading = false,
                teacher = t,
                students = kids,
                studentId = kids.singleOrNull()?.id,
                subject = t.subjects?.firstOrNull(),
                defaultCard = cards.firstOrNull { c -> c.isDefault } ?: cards.firstOrNull(),
                payAfterWithCard = cards.isNotEmpty(),
            )
        }
        loadSlots()
    }

    fun edit(transform: (BookUi) -> BookUi) = _ui.update(transform)

    fun setDate(date: LocalDate) {
        _ui.update { it.copy(date = date, slot = null) }
        loadSlots()
    }

    private fun loadSlots() = viewModelScope.launch {
        _ui.update { it.copy(slotsLoading = true) }
        val result = repo.availability(teacherId, _ui.value.date.toString())
        val now = java.time.Instant.now()
        _ui.update {
            val a = result.getOrNull()
            it.copy(
                slotsLoading = false,
                slots = (a?.slots?.ifEmpty { null } ?: a?.availableSlots)
                    ?.filter { s -> za.co.taalimx.app.util.parseInstant(s.start)?.isAfter(now) == true }
                    .orEmpty(),
            )
        }
    }

    fun book() = viewModelScope.launch {
        val s = _ui.value
        val slot = s.slot ?: return@launch
        val studentId = s.studentId ?: return@launch
        val subject = s.subject ?: return@launch
        val withCard = s.defaultCard != null && s.payAfterWithCard
        val weekly = withCard && s.repeatWeekly
        val delivery = if (s.online) "online" else "in_person"
        _ui.update { it.copy(submitting = true, error = null, outstandingBlock = false, stage = "Checking the time…") }

        // A short, staged wait reads as care being taken (and covers network jitter)
        val started = System.currentTimeMillis()
        val request = async {
            if (weekly) {
                repo.bookWeekly(RecurringRequest(teacherId, studentId, subject, slot.start, delivery)).map { it to null }
            } else {
                repo.bookClass(
                    CreateClassRequest(
                        teacherId = teacherId, studentId = studentId, subject = subject,
                        startTime = slot.start, endTime = slot.end,
                        payment = if (withCard) "card" else "prepay", deliveryMode = delivery,
                    )
                ).map { null to it }
            }
        }
        delay(450)
        _ui.update { it.copy(stage = if (weekly) "Reserving your weekly slot…" else "Reserving your slot…") }
        val result = request.await()
        if (result.isSuccess && withCard) {
            _ui.update { it.copy(stage = "Linking your card…") }
            delay(350)
        }
        (1100 - (System.currentTimeMillis() - started)).takeIf { it > 0 }?.let { delay(it) }

        result.onSuccess { (series, single) ->
            _ui.update { it.copy(submitting = false, stage = null, booked = single, bookedWeekly = series) }
        }.onFailure { e ->
            val code = (e as? ApiException)?.code
            val taken = code == "SLOT_TAKEN" || code == "OUTSIDE_AVAILABILITY"
            _ui.update {
                it.copy(
                    submitting = false,
                    stage = null,
                    slot = if (taken) null else it.slot,
                    error = if (taken) "That time was just taken. Here are the times still free." else e.message,
                    outstandingBlock = code == "OUTSTANDING_BALANCE",
                )
            }
            if (taken) loadSlots()
        }
    }
}

// ---------- My classes ----------

data class ParentClassesUi(
    val state: LoadState<List<ClassItem>> = LoadState.Loading,
    val outstanding: Outstanding? = null,
    val message: String? = null,
    val busyClassId: Int? = null,
)

class ParentClassesViewModel(private val repo: TaalimXRepository) : ViewModel() {
    private val _ui = MutableStateFlow(ParentClassesUi())
    val ui: StateFlow<ParentClassesUi> = _ui.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _ui.update { it.copy(state = LoadState.Loading) }
        val classes = repo.parentClasses().toLoadState()
        val outstanding = repo.outstanding().getOrNull()
        _ui.update { it.copy(state = classes, outstanding = outstanding) }
    }

    fun cancel(item: ClassItem, reason: String?) = viewModelScope.launch {
        _ui.update { it.copy(busyClassId = item.id) }
        repo.cancelClass(item.id, reason)
            .onSuccess { res ->
                _ui.update {
                    it.copy(
                        busyClassId = null,
                        message = if (res.refundDue == true) "Class cancelled. Your refund will be processed by TaalimX."
                        else "Class cancelled.",
                    )
                }
                load()
            }
            .onFailure { e -> _ui.update { it.copy(busyClassId = null, message = e.message) } }
    }

    fun retry(paymentId: Int) = viewModelScope.launch {
        repo.retryCharge(paymentId)
            .onSuccess { _ui.update { it.copy(message = "Payment successful — thank you!") }; load() }
            .onFailure { e -> _ui.update { it.copy(message = e.message) } }
    }

    fun consumeMessage() = _ui.update { it.copy(message = null) }
}

// ---------- Saved cards ----------

data class CardsUi(
    val state: LoadState<List<PaymentMethod>> = LoadState.Loading,
    val outstanding: Outstanding? = null,
    val message: String? = null,
    val waitingForCard: Boolean = false,
)

class PaymentMethodsViewModel(private val repo: TaalimXRepository) : ViewModel() {
    private val _ui = MutableStateFlow(CardsUi())
    val ui: StateFlow<CardsUi> = _ui.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        val cards = repo.paymentMethods().toLoadState()
        val outstanding = repo.outstanding().getOrNull()
        _ui.update { it.copy(state = cards, outstanding = outstanding) }
    }

    /** After the provider's save-card page: the card appears once the webhook lands. */
    fun awaitNewCard() = viewModelScope.launch {
        val before = (repo.paymentMethods().getOrNull() ?: emptyList()).map { it.id }.toSet()
        _ui.update { it.copy(waitingForCard = true) }
        repeat(8) {
            delay(2000)
            val cards = repo.paymentMethods().getOrNull() ?: return@repeat
            if (cards.any { it.id !in before } || (before.isEmpty() && cards.isNotEmpty())) {
                _ui.update { it.copy(state = LoadState.Data(cards), waitingForCard = false, message = "Card saved") }
                return@launch
            }
        }
        _ui.update { it.copy(waitingForCard = false, message = "We're still confirming your card. Pull to refresh in a moment.") }
        load()
    }

    fun setDefault(id: Int) = viewModelScope.launch {
        repo.setDefaultCard(id).onFailure { e -> _ui.update { it.copy(message = e.message) } }
        load()
    }

    fun remove(id: Int) = viewModelScope.launch {
        repo.removeCard(id)
            .onSuccess { _ui.update { it.copy(message = "Card removed") } }
            .onFailure { e -> _ui.update { it.copy(message = e.message) } }
        load()
    }

    fun retry(paymentId: Int) = viewModelScope.launch {
        repo.retryCharge(paymentId)
            .onSuccess { _ui.update { it.copy(message = "Payment successful — thank you!") } }
            .onFailure { e -> _ui.update { it.copy(message = e.message) } }
        load()
    }

    fun consumeMessage() = _ui.update { it.copy(message = null) }
}
