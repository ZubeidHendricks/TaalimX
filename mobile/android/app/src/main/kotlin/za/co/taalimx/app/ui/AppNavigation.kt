package za.co.taalimx.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.School
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import za.co.taalimx.app.data.CheckoutPurpose
import za.co.taalimx.app.data.Session
import za.co.taalimx.app.ui.auth.ForgotPasswordScreen
import za.co.taalimx.app.ui.auth.LoginScreen
import za.co.taalimx.app.ui.common.gentleSpring
import za.co.taalimx.app.ui.notifications.InboxScreen
import za.co.taalimx.app.ui.notifications.NotificationBell
import za.co.taalimx.app.ui.notifications.NotificationPrefsScreen
import za.co.taalimx.app.ui.notifications.UnreadPoller
import za.co.taalimx.app.ui.notifications.VerifyEmailBanner
import za.co.taalimx.app.ui.notifications.notificationRoute
import za.co.taalimx.app.ui.parent.WeeklyLessonsScreen
import za.co.taalimx.app.ui.teacher.AvailabilityScreen
import za.co.taalimx.app.ui.teacher.TeacherSetupCard
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.TopAppBar
import androidx.navigation.NavGraphBuilder
import za.co.taalimx.app.ui.auth.RegisterScreen
import za.co.taalimx.app.ui.classroom.ClassroomScreen
import za.co.taalimx.app.ui.common.ErrorBox
import za.co.taalimx.app.ui.common.LoadingBox
import za.co.taalimx.app.ui.common.LocalAppContainer
import za.co.taalimx.app.ui.parent.AccountScreen
import za.co.taalimx.app.ui.parent.BookClassScreen
import za.co.taalimx.app.ui.parent.OnboardingScreen
import za.co.taalimx.app.ui.parent.ParentChildrenSection
import za.co.taalimx.app.ui.parent.ParentClassesScreen
import za.co.taalimx.app.ui.parent.PaymentMethodsScreen
import za.co.taalimx.app.ui.parent.TeacherDetailScreen
import za.co.taalimx.app.ui.parent.TeachersScreen
import za.co.taalimx.app.ui.payment.CHECKOUT_ROUTE
import za.co.taalimx.app.ui.payment.CheckoutWebViewScreen
import za.co.taalimx.app.ui.payment.PaymentResultScreen
import za.co.taalimx.app.ui.payment.openCheckout
import za.co.taalimx.app.ui.teacher.PayoutDetailsScreen
import za.co.taalimx.app.ui.teacher.TeacherClassesScreen
import za.co.taalimx.app.ui.teacher.WalletScreen

/** Set on the previous back-stack entry when the user returns from a save-card page. */
private const val CARD_RETURNED = "card_returned"

@Composable
fun AppRoot() {
    val container = LocalAppContainer.current
    val session by container.tokenStore.session.collectAsState()
    // On start, report the device timezone if the server has a different one (after travelling)
    LaunchedEffect(session?.userId) { if (session != null) container.repository.syncTimezoneOnStart() }
    when (val s = session) {
        null -> AuthFlow()
        else -> when (s.role) {
            "parent" -> ParentApp(s)
            "teacher" -> TeacherApp(s)
            else -> AdminNotice(onLogout = container.repository::logout)
        }
    }
}

@Composable
private fun AuthFlow() {
    val nav = rememberNavController()
    NavHost(nav, startDestination = "login", modifier = Modifier.safeDrawingPadding()) {
        composable("login") {
            LoginScreen(onRegister = { nav.navigate("register") }, onForgot = { nav.navigate("forgot") })
        }
        composable("forgot") { ForgotPasswordScreen(onBack = { nav.popBackStack() }) }
        composable("register") { RegisterScreen(onBack = { nav.popBackStack() }) }
    }
}

@Composable
private fun AdminNotice(onLogout: () -> Unit) {
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("Admin account", style = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(8.dp))
        Text("Platform administration is done on the TaalimX web dashboard.", textAlign = TextAlign.Center)
        Spacer(Modifier.height(24.dp))
        OutlinedButton(onClick = onLogout) { Text("Sign out") }
    }
}

private data class Tab(val route: String, val label: String, val icon: ImageVector)

@Composable
private fun BottomBar(nav: NavHostController, tabs: List<Tab>) {
    val entry by nav.currentBackStackEntryAsState()
    val current = entry?.destination?.route
    if (tabs.none { it.route == current }) return
    NavigationBar {
        tabs.forEach { tab ->
            NavigationBarItem(
                selected = current == tab.route,
                onClick = {
                    nav.navigate(tab.route) {
                        popUpTo(nav.graph.findStartDestination().id) { saveState = true }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                icon = { Icon(tab.icon, contentDescription = null) },
                label = { Text(tab.label) },
            )
        }
    }
}

/** Title + notifications bell on tab screens, with the "confirm your email" banner below. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TopBar(nav: NavHostController, tabs: List<Tab>) {
    val entry by nav.currentBackStackEntryAsState()
    val current = entry?.destination?.route
    val tab = tabs.firstOrNull { it.route == current } ?: return
    Column {
        TopAppBar(
            title = {
                AnimatedContent(tab.label, transitionSpec = {
                    fadeIn(gentleSpring()) togetherWith fadeOut(gentleSpring())
                }, label = "title") { Text(it) }
            },
            actions = { NotificationBell(onClick = { nav.navigate("inbox") }) },
        )
        VerifyEmailBanner()
    }
}

/** Inbox + settings routes, shared by both roles. */
private fun NavGraphBuilder.notificationRoutes(nav: NavHostController, role: String) {
    composable("inbox") {
        InboxScreen(
            onOpenLink = { link -> notificationRoute(link, role)?.let { nav.navigate(it) { launchSingleTop = true } } },
            onPreferences = { nav.navigate("notification-settings") },
        )
    }
    composable("notification-settings") { NotificationPrefsScreen(onSaved = { nav.popBackStack() }) }
}

@Composable
private fun SettingsLinks(nav: NavHostController) {
    OutlinedButton(onClick = { nav.navigate("notification-settings") }, modifier = Modifier.fillMaxWidth()) {
        Text("Notification settings")
    }
}

// ---------- Parent ----------

private val parentTabs = listOf(
    Tab("teachers", "Teachers", Icons.Outlined.School),
    Tab("classes", "My classes", Icons.Outlined.CalendarMonth),
    Tab("cards", "Cards", Icons.Outlined.CreditCard),
    Tab("account", "Account", Icons.Outlined.Person),
)

@Composable
private fun ParentApp(session: Session) {
    val container = LocalAppContainer.current
    val repo = container.repository
    // Decide the start destination once: unfinished onboarding goes to the wizard
    var start by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(attempt) {
        error = null
        repo.onboarding()
            .onSuccess { start = if (it.completed) "classes" else "onboarding" }
            .onFailure { error = it.message }
    }
    if (start == null) {
        if (error != null) ErrorBox(error!!, onRetry = { attempt++ }) else LoadingBox()
        return
    }

    val nav = rememberNavController()
    UnreadPoller()
    Scaffold(topBar = { TopBar(nav, parentTabs) }, bottomBar = { BottomBar(nav, parentTabs) }) { padding ->
        NavHost(nav, startDestination = start!!, modifier = Modifier.padding(padding).consumeWindowInsets(padding)) {
            composable("onboarding") { entry ->
                val returned by entry.savedStateHandle.getStateFlow(CARD_RETURNED, false).collectAsState()
                OnboardingScreen(
                    cardReturned = returned,
                    onCardReturnHandled = { entry.savedStateHandle[CARD_RETURNED] = false },
                    onStartCardSetup = { nav.openCheckout(container, it, CheckoutPurpose.SaveCard) },
                    onDone = {
                        nav.navigate("teachers") { popUpTo("onboarding") { inclusive = true } }
                    },
                )
            }
            composable("teachers") { TeachersScreen(onTeacher = { nav.navigate("teacher/$it") }) }
            composable("teacher/{id}", listOf(navArgument("id") { type = NavType.IntType })) { entry ->
                TeacherDetailScreen(entry.arguments!!.getInt("id"), onBook = { nav.navigate("book/$it") })
            }
            composable("book/{id}", listOf(navArgument("id") { type = NavType.IntType })) { entry ->
                BookClassScreen(
                    teacherId = entry.arguments!!.getInt("id"),
                    onBookedWithCard = {
                        nav.navigate("classes") { popUpTo("teachers") }
                    },
                    onPrepay = { classId, descriptor ->
                        nav.openCheckout(container, descriptor, CheckoutPurpose.Prepay(classId))
                    },
                    onSettleBalance = { nav.navigate("classes") },
                )
            }
            composable("classes") {
                ParentClassesScreen(
                    onPay = { classId, d -> nav.openCheckout(container, d, CheckoutPurpose.Prepay(classId)) },
                    onJoin = { nav.navigate("classroom/$it") },
                    onFindTeacher = { nav.navigate("teachers") },
                    onWeekly = { nav.navigate("weekly") },
                )
            }
            composable("weekly") { WeeklyLessonsScreen(onFindTeacher = { nav.navigate("teachers") }) }
            notificationRoutes(nav, "parent")
            composable("cards") { entry ->
                val returned by entry.savedStateHandle.getStateFlow(CARD_RETURNED, false).collectAsState()
                PaymentMethodsScreen(
                    cardReturned = returned,
                    onCardReturnHandled = { entry.savedStateHandle[CARD_RETURNED] = false },
                    onAddCard = { nav.openCheckout(container, it, CheckoutPurpose.SaveCard) },
                )
            }
            composable("account") {
                AccountScreen(session.email, onLogout = repo::logout) {
                    ParentChildrenSection()
                    Spacer(Modifier.height(16.dp))
                    OutlinedButton(onClick = { nav.navigate("weekly") }, modifier = Modifier.fillMaxWidth()) { Text("Weekly lessons") }
                    Spacer(Modifier.height(8.dp))
                    SettingsLinks(nav)
                }
            }
            composable(CHECKOUT_ROUTE) {
                val pending = container.pendingCheckout
                CheckoutWebViewScreen(
                    descriptor = pending?.descriptor,
                    onClose = { nav.popBackStack() },
                    onReturn = { ret ->
                        when (val purpose = pending?.purpose) {
                            is CheckoutPurpose.Prepay -> {
                                container.pendingCheckout = null
                                if (ret.cancelled) {
                                    nav.navigate("classes") { popUpTo("classes") { inclusive = true } }
                                } else {
                                    val token = ret.params["token"]?.takeIf { ret.params["provider"] == "paypal" }
                                    nav.navigate("payment-result/${purpose.classId}?token=${token.orEmpty()}") {
                                        popUpTo(CHECKOUT_ROUTE) { inclusive = true }
                                    }
                                }
                            }
                            CheckoutPurpose.SaveCard, null -> {
                                container.pendingCheckout = null
                                nav.previousBackStackEntry?.savedStateHandle?.set(CARD_RETURNED, !ret.cancelled)
                                nav.popBackStack()
                            }
                        }
                    },
                )
            }
            composable(
                "payment-result/{classId}?token={token}",
                listOf(
                    navArgument("classId") { type = NavType.IntType },
                    navArgument("token") { type = NavType.StringType; defaultValue = "" },
                ),
            ) { entry ->
                PaymentResultScreen(
                    classId = entry.arguments!!.getInt("classId"),
                    paypalOrderId = entry.arguments!!.getString("token")?.takeIf { it.isNotBlank() },
                    onDone = { nav.navigate("classes") { popUpTo("classes") { inclusive = true } } },
                )
            }
            composable("classroom/{id}", listOf(navArgument("id") { type = NavType.IntType })) { entry ->
                ClassroomScreen(entry.arguments!!.getInt("id"), onLeave = { nav.popBackStack() })
            }
        }
    }
}

// ---------- Teacher ----------

private val teacherTabs = listOf(
    Tab("classes", "Classes", Icons.Outlined.CalendarMonth),
    Tab("availability", "Hours", Icons.Outlined.Schedule),
    Tab("wallet", "Earnings", Icons.Outlined.Payments),
    Tab("payouts", "Payouts", Icons.Outlined.AccountBalance),
    Tab("account", "Account", Icons.Outlined.Person),
)

@Composable
private fun TeacherApp(session: Session) {
    val container = LocalAppContainer.current
    val nav = rememberNavController()
    UnreadPoller()
    Scaffold(topBar = { TopBar(nav, teacherTabs) }, bottomBar = { BottomBar(nav, teacherTabs) }) { padding ->
        NavHost(nav, startDestination = "classes", modifier = Modifier.padding(padding).consumeWindowInsets(padding)) {
            composable("classes") { TeacherClassesScreen(onJoin = { nav.navigate("classroom/$it") }) }
            composable("availability") { AvailabilityScreen() }
            notificationRoutes(nav, "teacher")
            composable("wallet") { WalletScreen() }
            composable("payouts") { PayoutDetailsScreen() }
            composable("account") {
                AccountScreen(session.email, onLogout = container.repository::logout) {
                    TeacherSetupCard(
                        onHours = { nav.navigate("availability") { launchSingleTop = true } },
                        onPayouts = { nav.navigate("payouts") { launchSingleTop = true } },
                    )
                    SettingsLinks(nav)
                    Spacer(Modifier.height(16.dp))
                    Text(
                        "Update your price, bio and subjects, or connect Stripe, on the TaalimX website.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            composable("classroom/{id}", listOf(navArgument("id") { type = NavType.IntType })) { entry ->
                ClassroomScreen(entry.arguments!!.getInt("id"), onLeave = { nav.popBackStack() })
            }
        }
    }
}
