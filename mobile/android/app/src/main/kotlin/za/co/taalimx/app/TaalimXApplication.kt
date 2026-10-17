package za.co.taalimx.app

import android.app.Application
import za.co.taalimx.app.data.AppContainer

class TaalimXApplication : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
