# Production Checklist

- [ ] All env vars set in the Vercel dashboard
- [ ] Supabase connection pooling enabled (PgBouncer)
- [ ] RLS policies tested
- [ ] `CRON_SECRET` rotated from any default or placeholder value
- [ ] Google OAuth callback URL updated to the production domain
- [ ] Resend sending domain verified for email deliverability
- [ ] Error monitoring set up (`Sentry` recommended)
- [ ] Rate limiting enabled on `/api/chat` at 10 requests per minute per user
- [ ] Database backups enabled in Supabase
- [ ] Vercel Analytics enabled
- [ ] Load tested with 50 concurrent regulation analyses
