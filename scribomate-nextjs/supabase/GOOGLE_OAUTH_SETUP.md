# Google OAuth Setup Guide for Scribomate

Complete step-by-step guide to enable Google Sign-In for your Supabase project.

---

## Part 1: Google Cloud Console Setup

### Step 1: Create/Select Google Cloud Project

1. Go to **Google Cloud Console**: https://console.cloud.google.com/
2. Click the project dropdown at the top (next to "Google Cloud")
3. Click **"New Project"** or select existing project
4. Enter project name: `Scribomate` (or your preferred name)
5. Click **"Create"**

### Step 2: Configure OAuth Consent Screen

1. In the left sidebar, go to: **APIs & Services → OAuth consent screen**
2. Select **"External"** (unless you have Google Workspace)
3. Click **"Create"**

**Fill in the following fields:**

| Field | Value |
|-------|-------|
| **App name** | `Scribomate` |
| **User support email** | Your email address |
| **App logo** | (Optional - upload if you have one) |
| **Application home page** | `https://scribomate.com` (or your domain) |
| **Authorized domains** | `scribomate.com` (add your domain if you have one) |
| **Developer contact email** | Your email address |

4. Click **"Save and Continue"**

### Step 3: Add Scopes

1. On the "Scopes" page, click **"Add or Remove Scopes"**
2. Select these scopes:
   - `../auth/userinfo.email`
   - `../auth/userinfo.profile`
   - `openid`
3. Click **"Update"**
4. Click **"Save and Continue"**

### Step 4: Add Test Users (Development Only)

For testing before publishing:

1. On "Test users" page, click **"Add Users"**
2. Add your email addresses (separated by commas)
3. Click **"Save and Continue"**
4. Click **"Back to Dashboard"**

### Step 5: Create OAuth 2.0 Client ID

1. In the left sidebar, go to: **APIs & Services → Credentials**
2. Click **"+ Create Credentials"** at the top
3. Select **"OAuth client ID"**
4. Choose **"Web application"**

**Fill in the following:**

| Field | Value |
|-------|-------|
| **Name** | `Scribomate Web Client` |
| **Authorized JavaScript origins** | See table below |
| **Authorized redirect URIs** | See table below |

**Authorized JavaScript origins:**
```
http://localhost:3000
http://localhost:19006
https://<your-project-ref>.supabase.co
```

**Authorized redirect URIs:**
```
http://localhost:3000/auth/callback
http://localhost:19006/auth/callback
https://<your-project-ref>.supabase.co/auth/v1/callback
```

5. Click **"Create"**

### Step 6: Copy Your Credentials

After creation, a dialog appears with:
- **Client ID** (looks like: `123456789-abc...googleusercontent.com`)
- **Client Secret** (looks like: `GOCSPX-...`)

**⚠️ IMPORTANT:** Copy both values immediately. You'll need them in the next step.

---

## Part 2: Supabase Configuration

### Step 1: Enable Google Provider

1. Go to your Supabase dashboard: https://<your-project-ref>.supabase.co
2. Navigate to: **Authentication → Providers**
3. Find **"Google"** in the list
4. Toggle it **ON**

### Step 2: Enter Google OAuth Credentials

In the Google provider settings:

| Field | Value |
|-------|-------|
| **Client ID (for OAuth)** | Paste the Client ID from Google Cloud Console |
| **Client Secret (for OAuth)** | Paste the Client Secret from Google Cloud Console |
| **Authorized Client IDs** | (Leave empty for now) |

### Step 3: Enable Redirect URL Whitelist (Optional)

Scroll down to **"Redirect URLs"** section:

1. Toggle **"Use a custom redirect URL"** if needed
2. Add your production domains when ready

### Step 4: Save Configuration

1. Click **"Save"** at the bottom

---

## Part 3: Get Supabase Callback URL

Supabase provides a callback URL that you already added to Google Cloud Console:

**Format:** `https://[PROJECT_REF].supabase.co/auth/v1/callback`

**Your URL:** `https://<your-project-ref>.supabase.co/auth/v1/callback`

✅ You already added this in Step 5 of Part 1!

---

## Part 4: Test the Integration

### Option A: Test via Supabase Dashboard

1. In Supabase, go to: **Authentication → Users**
2. Click **"Invite user"**
3. Select **"Sign in with Google"** (if available in test UI)

### Option B: Test via Your App

Use this code in your frontend (already in `AuthContext.tsx`):

```typescript
const signInWithGoogle = async () => {
  if (!supabase) throw new Error('Supabase client not initialized');
  
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
      redirectTo: window.location.origin  // Or http://localhost:19006 for Expo
    }
  });
  
  if (error) throw error;
};
```

### Testing Checklist

- [ ] Click "Sign in with Google" button
- [ ] Redirected to Google sign-in page
- [ ] Select/enter Google account
- [ ] Grant permissions
- [ ] Redirected back to your app
- [ ] Check Supabase dashboard: **Authentication → Users**
- [ ] Verify user appears in list
- [ ] Check `user_profiles` table: `SELECT * FROM user_profiles;`
- [ ] Check `user_quotas` table: `SELECT * FROM user_quotas;`

---

## Part 5: Production Checklist

Before launching:

### Google Cloud Console

- [ ] **Publish OAuth consent screen** (change from "Testing" to "In Production")
- [ ] Add production domains to **Authorized domains**
- [ ] Add production redirect URIs:
  ```
  https://scribomate.com/auth/callback
  https://app.scribomate.com/auth/callback
  https://<your-project-ref>.supabase.co/auth/v1/callback
  ```

### Supabase

- [ ] Add production site URL: **Authentication → URL Configuration → Site URL**
  ```
  https://scribomate.com
  ```
- [ ] Add production redirect URLs: **Authentication → URL Configuration → Redirect URLs**
  ```
  https://scribomate.com/**
  https://app.scribomate.com/**
  ```

### Security

- [ ] **Never commit** Google Client Secret to git
- [ ] Store secrets in Supabase only (already configured)
- [ ] Use environment variables for frontend URLs

---

## Troubleshooting

### Error: "redirect_uri_mismatch"

**Solution:** Add the exact redirect URI to Google Cloud Console → Credentials → Your OAuth Client → Authorized redirect URIs

### Error: "Access blocked: This app's request is invalid"

**Solution:** Make sure OAuth consent screen is configured and your email is added as a test user

### Error: "idpiframe_initialization_failed" 

**Solution:** Check that Authorized JavaScript origins includes your app's origin (with protocol and port)

### User not created in database

**Check:**
1. Trigger exists: `SELECT * FROM information_schema.triggers WHERE trigger_name = 'on_auth_user_created';`
2. Function exists: `SELECT * FROM pg_proc WHERE proname = 'handle_new_user';`
3. Check Supabase logs: **Project Settings → Logs → Database**

### Redirect doesn't work after sign-in

**Solution:** Make sure `redirectTo` parameter matches one of your authorized redirect URIs

---

## Quick Reference

### Your Supabase URLs

- **Dashboard:** https://<your-project-ref>.supabase.co
- **API URL:** https://<your-project-ref>.supabase.co
- **Callback URL:** https://<your-project-ref>.supabase.co/auth/v1/callback

### Development URLs

- **Frontend (Expo):** http://localhost:19006
- **Backend API:** http://localhost:3001

### Environment Variables Summary

**Backend (.env):**
```bash
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_KEY=eyJh...  # Anon key
SUPABASE_SERVICE_KEY=eyJh...  # Service role key
```

**Frontend (.env):**
```bash
EXPO_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJh...  # Same as backend SUPABASE_KEY
```

---

## Summary

✅ **What you did:**
1. Created Google OAuth client with redirect URIs
2. Configured Supabase to use Google provider
3. Both systems now connected via OAuth 2.0 flow

✅ **What happens when a user signs in:**
1. User clicks "Sign in with Google"
2. Redirects to Google's sign-in page
3. User authorizes your app
4. Google redirects back with auth code
5. Supabase exchanges code for tokens
6. Supabase creates user in `auth.users`
7. **Trigger fires:** `on_auth_user_created` → creates `user_profiles` row
8. **Trigger fires:** `on_profile_created` → creates `user_quotas` row
9. User is signed in! 🎉

---

**Need help?** Check Supabase documentation: https://supabase.com/docs/guides/auth/social-login/auth-google
