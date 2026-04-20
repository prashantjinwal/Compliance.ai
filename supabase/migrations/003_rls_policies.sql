ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regulations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.risk_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS organizations_isolation ON public.organizations;
CREATE POLICY organizations_isolation ON public.organizations
USING (
  id = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS users_isolation ON public.users;
CREATE POLICY users_isolation ON public.users
USING (
  "organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS regulations_isolation ON public.regulations;
CREATE POLICY regulations_isolation ON public.regulations
USING (
  "organizationId" IS NULL OR
  "organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS risk_items_isolation ON public.risk_items;
CREATE POLICY risk_items_isolation ON public.risk_items
USING (
  "organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS compliance_tasks_isolation ON public.compliance_tasks;
CREATE POLICY compliance_tasks_isolation ON public.compliance_tasks
USING (
  "organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS task_comments_isolation ON public.task_comments;
CREATE POLICY task_comments_isolation ON public.task_comments
USING (
  EXISTS (
    SELECT 1
    FROM public.compliance_tasks AS ct
    WHERE ct.id = "taskId"
      AND ct."organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
  )
);

DROP POLICY IF EXISTS audit_logs_isolation ON public.audit_logs;
CREATE POLICY audit_logs_isolation ON public.audit_logs
USING (
  "organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS alert_rules_isolation ON public.alert_rules;
CREATE POLICY alert_rules_isolation ON public.alert_rules
USING (
  "organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS notifications_isolation ON public.notifications;
CREATE POLICY notifications_isolation ON public.notifications
USING (
  "organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
);

DROP POLICY IF EXISTS accounts_isolation ON public.accounts;
CREATE POLICY accounts_isolation ON public.accounts
USING (
  EXISTS (
    SELECT 1
    FROM public.users AS u
    WHERE u.id = "userId"
      AND u."organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
  )
);

DROP POLICY IF EXISTS sessions_isolation ON public.sessions;
CREATE POLICY sessions_isolation ON public.sessions
USING (
  EXISTS (
    SELECT 1
    FROM public.users AS u
    WHERE u.id = "userId"
      AND u."organizationId" = nullif(current_setting('app.organization_id', true), '')::uuid
  )
);
