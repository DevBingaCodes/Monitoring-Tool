import axios from "axios"
import { createContext, useCallback, useContext, useEffect, useState } from "react"
import { endpoint } from "../api"

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const [authError, setAuthError] = useState(null)

    const refreshUser = useCallback(async () => {
        try {
            const response = await axios.get(`${endpoint}/auth/me`)
            setUser(response.data.user)
            setAuthError(null)
            return response.data.user
        } catch (error) {
            setUser(null)
            if (error.response?.status !== 401) {
                setAuthError("Could not check your sign-in. Please try again.")
            } else {
                setAuthError(null)
            }
            return null
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        refreshUser()
    }, [refreshUser])

    const logout = async () => {
        await axios.post(`${endpoint}/auth/logout`)
        setUser(null)
        setAuthError(null)
    }

    return (
        <AuthContext.Provider value={{ user, loading, authError, refreshUser, logout }}>
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    const context = useContext(AuthContext)
    if (!context) throw new Error("useAuth must be used inside AuthProvider")
    return context
}
