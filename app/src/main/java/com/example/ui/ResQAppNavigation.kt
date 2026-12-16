package com.example.ui

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.DirectionsRun
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.CrisisAlert
import androidx.compose.material.icons.filled.LocalHospital
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.PersonSearch
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.SupervisorAccount
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.credentials.CredentialManager
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.example.R
import com.example.core.NetworkMonitor
import com.example.data.ai.ResQAiService
import com.example.data.local.ResQDatabase
import com.example.data.model.UserProfile
import com.example.data.model.UserRole
import com.example.data.repository.ResQRepository
import com.example.data.repository.attemptAutoSignIn
import com.example.data.repository.authStateFlow
import com.example.data.repository.signOutUser
import com.example.ui.screens.AdminWorkspace
import com.example.ui.screens.AuthScreen
import com.example.ui.screens.AuthorityWorkspace
import com.example.ui.screens.CitizenWorkspace
import com.example.ui.screens.FacilitiesScreen
import com.example.ui.screens.GeospatialMapScreen
import com.example.ui.screens.MissingPersonsScreen
import com.example.ui.screens.ResponderWorkspace
import com.example.ui.theme.EmergencyRed
import com.example.ui.theme.NavyDeep
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.StatusSuccess
import com.example.ui.viewmodel.ResQViewModel
import com.example.ui.viewmodel.UiState
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore

private enum class AppDestination(val tag: String) {
    COMMAND("nav_command"),
    MAP("nav_map"),
    FACILITIES("nav_facilities"),
    MISSING("nav_missing")
}

@Composable
fun ResQAppRoot() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val credentialManager = remember(context) { CredentialManager.create(context) }
    val currentUser by remember { Firebase.auth.authStateFlow() }
        .collectAsStateWithLifecycle(initialValue = Firebase.auth.currentUser)
    var autoSignInChecked by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        if (Firebase.auth.currentUser == null && !autoSignInChecked) {
            autoSignInChecked = true
            attemptAutoSignIn(
                context = context,
                credentialManager = credentialManager,
                onAuthSuccess = {},
                onUnauthenticated = {},
                scope = scope
            )
        }
    }

    val user = currentUser
    if (user == null) {
        AuthScreen(onAuthSuccess = {})
    } else {
        key(user.uid) {
            val resQViewModel: ResQViewModel = viewModel(
                key = user.uid,
                factory = viewModelFactory {
                    initializer {
                        val app = this[APPLICATION_KEY] as Application
                        val db = FirebaseFirestore.getInstance(
                            app.getString(R.string.firestore_database_id)
                        )
                        val dao = ResQDatabase.getInstance(app).offlineSosDao()
                        val repo = ResQRepository(db = db, offlineSosDao = dao)
                        ResQViewModel(
                            repository = repo,
                            aiService = ResQAiService(),
                            networkMonitor = NetworkMonitor(app),
                            currentUserId = user.uid
                        )
                    }
                }
            )
            AuthenticatedShell(
                viewModel = resQViewModel,
                credentialManager = credentialManager
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AuthenticatedShell(
    viewModel: ResQViewModel,
    credentialManager: CredentialManager
) {
    val scope = rememberCoroutineScope()
    val profileState by viewModel.userProfileState.collectAsStateWithLifecycle()
    val effectiveRole by viewModel.effectiveRole.collectAsStateWithLifecycle()
    val incidentsState by viewModel.visibleIncidentsState.collectAsStateWithLifecycle()
    val teamsState by viewModel.rescueTeamsState.collectAsStateWithLifecycle()
    val facilitiesState by viewModel.facilitiesState.collectAsStateWithLifecycle()
    val missingPersonsState by viewModel.missingPersonsState.collectAsStateWithLifecycle()
    val toastMessage by viewModel.toastMessage.collectAsStateWithLifecycle()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()

    val profile: UserProfile? = (profileState as? UiState.Success)?.data
    val actualRole = profile?.parsedRole ?: UserRole.CITIZEN
    val incidents = (incidentsState as? UiState.Success)?.data.orEmpty()
    val teams = (teamsState as? UiState.Success)?.data.orEmpty()
    val facilities = (facilitiesState as? UiState.Success)?.data.orEmpty()
    val missingPersons = (missingPersonsState as? UiState.Success)?.data.orEmpty()

    var currentTab by remember { mutableStateOf(AppDestination.COMMAND) }
    var showRoleMenu by remember { mutableStateOf(false) }
    var showAccountDialog by remember { mutableStateOf(false) }
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(toastMessage) {
        val msg = toastMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearToast()
        }
    }

    BackHandler(enabled = currentTab != AppDestination.COMMAND) {
        currentTab = AppDestination.COMMAND
    }

    if (profile != null && !profile.active) {
        DisabledAccountScreen(
            email = profile.email,
            onSignOut = {
                signOutUser(credentialManager = credentialManager, scope = scope)
            }
        )
        return
    }

    val commandLabel = when (effectiveRole) {
        UserRole.CITIZEN -> "SOS"
        UserRole.RESPONDER -> "Missions"
        UserRole.AUTHORITY -> "Command"
        UserRole.ADMIN -> "Admin"
    }
    val commandIcon: ImageVector = when (effectiveRole) {
        UserRole.CITIZEN -> Icons.Filled.CrisisAlert
        UserRole.RESPONDER -> Icons.AutoMirrored.Filled.DirectionsRun
        UserRole.AUTHORITY -> Icons.Filled.Shield
        UserRole.ADMIN -> Icons.Filled.AdminPanelSettings
    }

    val destinations = remember(effectiveRole) {
        listOf(
            Triple(AppDestination.COMMAND, commandLabel, commandIcon),
            Triple(AppDestination.MAP, "Live Map", Icons.Filled.Map),
            Triple(AppDestination.FACILITIES, "Facilities", Icons.Filled.LocalHospital),
            Triple(AppDestination.MISSING, "Missing", Icons.Filled.PersonSearch)
        )
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val useRail = maxWidth >= 840.dp

        Scaffold(
            contentWindowInsets = WindowInsets.safeDrawing,
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            topBar = {
                TopAppBar(
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = NavyDeep,
                        titleContentColor = Color.White,
                        actionIconContentColor = Color.White
                    ),
                    title = {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Column(modifier = Modifier.weight(1f, fill = false)) {
                                Text(
                                    text = "ResQAI",
                                    style = MaterialTheme.typography.titleLarge,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = if (actualRole == UserRole.ADMIN && effectiveRole != UserRole.ADMIN) {
                                        "Admin • Previewing ${effectiveRole.label}"
                                    } else {
                                        "${effectiveRole.label} Workspace"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White.copy(alpha = 0.8f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Surface(
                                color = if (isOnline) StatusSuccess.copy(alpha = 0.25f) else EmergencyRed,
                                shape = RoundedCornerShape(50)
                            ) {
                                Text(
                                    text = if (isOnline) "ONLINE" else "OFFLINE",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                )
                            }
                        }
                    },
                    actions = {
                        if (actualRole == UserRole.ADMIN) {
                            Box {
                                IconButton(
                                    onClick = { showRoleMenu = true },
                                    modifier = Modifier.testTag("admin_role_switcher_button")
                                ) {
                                    Icon(
                                        imageVector = Icons.Filled.SupervisorAccount,
                                        contentDescription = "Switch workspace role view"
                                    )
                                }
                                DropdownMenu(
                                    expanded = showRoleMenu,
                                    onDismissRequest = { showRoleMenu = false }
                                ) {
                                    UserRole.entries.forEach { roleOption ->
                                        DropdownMenuItem(
                                            text = {
                                                Text(
                                                    text = if (effectiveRole == roleOption) {
                                                        "✓ ${roleOption.label} Workspace"
                                                    } else {
                                                        "${roleOption.label} Workspace"
                                                    }
                                                )
                                            },
                                            onClick = {
                                                viewModel.switchAdminPreviewRole(roleOption)
                                                currentTab = AppDestination.COMMAND
                                                showRoleMenu = false
                                            }
                                        )
                                    }
                                }
                            }
                        }

                        IconButton(
                            onClick = { showAccountDialog = true },
                            modifier = Modifier.testTag("account_menu_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.Logout,
                                contentDescription = "Account and sign out"
                            )
                        }
                    }
                )
            },
            bottomBar = {
                if (!useRail) {
                    NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                        destinations.forEach { (dest, label, icon) ->
                            NavigationBarItem(
                                selected = currentTab == dest,
                                onClick = { currentTab = dest },
                                icon = { Icon(imageVector = icon, contentDescription = label) },
                                label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                modifier = Modifier.testTag(dest.tag)
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (useRail) {
                    NavigationRail(
                        containerColor = MaterialTheme.colorScheme.surface,
                        modifier = Modifier.fillMaxHeight()
                    ) {
                        Spacer(modifier = Modifier.size(12.dp))
                        destinations.forEach { (dest, label, icon) ->
                            NavigationRailItem(
                                selected = currentTab == dest,
                                onClick = { currentTab = dest },
                                icon = { Icon(imageVector = icon, contentDescription = label) },
                                label = { Text(label) },
                                modifier = Modifier.testTag(dest.tag)
                            )
                        }
                    }
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                    contentAlignment = Alignment.TopCenter
                ) {
                    val contentModifier = if (useRail) {
                        Modifier.widthIn(max = 1040.dp).fillMaxSize()
                    } else {
                        Modifier.fillMaxSize()
                    }

                    Box(modifier = contentModifier) {
                        when {
                            profileState is UiState.Loading -> {
                                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        CircularProgressIndicator(color = NavyPrimary)
                                        Text(
                                            text = "Initializing ResQAI command session...",
                                            style = MaterialTheme.typography.bodyMedium
                                        )
                                    }
                                }
                            }
                            else -> {
                                when (currentTab) {
                                    AppDestination.COMMAND -> {
                                        when (effectiveRole) {
                                            UserRole.CITIZEN -> CitizenWorkspace(
                                                viewModel = viewModel,
                                                profile = profile,
                                                role = effectiveRole,
                                                incidentsState = incidentsState,
                                                teams = teams,
                                                facilities = facilities
                                            )
                                            UserRole.RESPONDER -> ResponderWorkspace(
                                                viewModel = viewModel,
                                                role = effectiveRole,
                                                incidentsState = incidentsState,
                                                teams = teams,
                                                facilities = facilities
                                            )
                                            UserRole.AUTHORITY -> AuthorityWorkspace(
                                                viewModel = viewModel,
                                                role = effectiveRole,
                                                incidentsState = incidentsState,
                                                teams = teams,
                                                facilities = facilities
                                            )
                                            UserRole.ADMIN -> AdminWorkspace(
                                                viewModel = viewModel,
                                                incidents = incidents,
                                                teams = teams
                                            )
                                        }
                                    }
                                    AppDestination.MAP -> GeospatialMapScreen(
                                        viewModel = viewModel,
                                        role = effectiveRole,
                                        incidents = incidents,
                                        teams = teams,
                                        facilities = facilities
                                    )
                                    AppDestination.FACILITIES -> FacilitiesScreen(
                                        viewModel = viewModel,
                                        role = effectiveRole,
                                        facilities = facilities
                                    )
                                    AppDestination.MISSING -> MissingPersonsScreen(
                                        viewModel = viewModel,
                                        role = effectiveRole,
                                        missingPersons = missingPersons
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAccountDialog) {
        AlertDialog(
            onDismissRequest = { showAccountDialog = false },
            title = { Text("ResQAI Session") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = profile?.displayName ?: Firebase.auth.currentUser?.displayName ?: "Authenticated User",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = profile?.email ?: Firebase.auth.currentUser?.email ?: "",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(
                        text = "Assigned Role: ${actualRole.label}",
                        style = MaterialTheme.typography.labelMedium,
                        color = NavyPrimary,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        showAccountDialog = false
                        signOutUser(credentialManager = credentialManager, scope = scope)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = EmergencyRed),
                    modifier = Modifier.testTag("confirm_sign_out_button")
                ) {
                    Text("Sign Out")
                }
            },
            dismissButton = {
                TextButton(onClick = { showAccountDialog = false }) {
                    Text("Close")
                }
            }
        )
    }
}

@Composable
private fun DisabledAccountScreen(
    email: String,
    onSignOut: () -> Unit
) {
    Scaffold { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier.widthIn(max = 420.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Icon(
                    imageVector = Icons.Filled.Shield,
                    contentDescription = null,
                    tint = EmergencyRed,
                    modifier = Modifier.size(48.dp)
                )
                Text(
                    text = "Account Suspended",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Access for $email has been disabled by a system administrator.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Button(
                    onClick = onSignOut,
                    colors = ButtonDefaults.buttonColors(containerColor = NavyPrimary),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Sign Out")
                }
            }
        }
    }
}
