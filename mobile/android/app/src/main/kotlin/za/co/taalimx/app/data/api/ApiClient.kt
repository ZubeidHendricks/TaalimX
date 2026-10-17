package za.co.taalimx.app.data.api

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import za.co.taalimx.app.BuildConfig
import za.co.taalimx.app.data.TokenStore
import java.io.IOException
import java.util.concurrent.TimeUnit

val AppJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    coerceInputValues = true
    isLenient = true
}

/** An API failure with the server's message, code (e.g. OUTSTANDING_BALANCE) and raw body. */
class ApiException(
    override val message: String,
    val status: Int? = null,
    val code: String? = null,
    val body: JsonObject? = null,
) : Exception(message)

object ApiClient {
    fun create(tokenStore: TokenStore): TaalimXApi {
        val auth = Interceptor { chain ->
            val request = chain.request()
            val token = tokenStore.token
            val authed = if (token != null) {
                request.newBuilder().header("Authorization", "Bearer $token").build()
            } else request
            val response = chain.proceed(authed)
            // Expired/invalid session: sign out (except on the login call itself)
            if (response.code == 401 && token != null && !request.url.encodedPath.endsWith("/auth/login") &&
                tokenStore.token == token
            ) {
                tokenStore.expire()
            }
            response
        }

        val client = OkHttpClient.Builder()
            .addInterceptor(auth)
            .apply {
                if (BuildConfig.DEBUG) {
                    addInterceptor(HttpLoggingInterceptor().apply { level = HttpLoggingInterceptor.Level.BASIC })
                }
            }
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(BuildConfig.API_URL.trimEnd('/') + "/")
            .client(client)
            .addConverterFactory(AppJson.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(TaalimXApi::class.java)
    }
}

/** Runs an API call and converts transport/HTTP failures into [ApiException]. */
suspend fun <T> apiCall(block: suspend () -> T): Result<T> = try {
    Result.success(block())
} catch (e: HttpException) {
    val raw = runCatching { e.response()?.errorBody()?.string() }.getOrNull()
    val body = raw?.let { runCatching { AppJson.parseToJsonElement(it) as? JsonObject }.getOrNull() }
    val message = body?.get("error")?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
        ?: when (e.code()) {
            401 -> "Please sign in again"
            403 -> "You don't have access to that"
            404 -> "Not found"
            else -> "Something went wrong (${e.code()})"
        }
    val code = body?.get("code")?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
    Result.failure(ApiException(message, e.code(), code, body))
} catch (e: IOException) {
    Result.failure(ApiException("Can't reach TaalimX. Check your connection and try again."))
} catch (e: kotlinx.serialization.SerializationException) {
    Result.failure(ApiException("Unexpected response from the server"))
}
