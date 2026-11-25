
CREATE TABLE erp_md_employee(
  id INT8  ,
  code VARCHAR(50)  ,
  name VARCHAR(200)  ,
  org_id INT8  ,
  status INT4  ,
  constraint PK_erp_md_employee primary key (id)
);

CREATE TABLE erp_md_currency(
  id INT8  ,
  code VARCHAR(50)  ,
  name VARCHAR(200)  ,
  symbol VARCHAR(50)  ,
  decimal_places INT4  ,
  is_functional BOOLEAN  ,
  constraint PK_erp_md_currency primary key (id)
);

CREATE TABLE erp_md_partner(
  id INT8  ,
  code VARCHAR(50)  ,
  name VARCHAR(200)  ,
  partner_type INT4  ,
  status INT4  ,
  credit_limit VARCHAR(50)  ,
  constraint PK_erp_md_partner primary key (id)
);

CREATE TABLE erp_md_organization(
  id INT8  ,
  code VARCHAR(50)  ,
  name VARCHAR(200)  ,
  org_type INT4  ,
  parent_id INT8  ,
  status INT4  ,
  constraint PK_erp_md_organization primary key (id)
);

CREATE TABLE erp_md_subject(
  id INT8  ,
  code VARCHAR(50)  ,
  name VARCHAR(200)  ,
  parent_id INT8  ,
  subject_class INT4  ,
  direction INT4  ,
  constraint PK_erp_md_subject primary key (id)
);

CREATE TABLE erp_prj_role(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  name VARCHAR(200) NOT NULL ,
  cost_rate NUMERIC(20,4)  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_role primary key (id)
);

CREATE TABLE erp_prj_project_type(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  name VARCHAR(200) NOT NULL ,
  default_subject_id INT8  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_project_type primary key (id)
);

create index IDX_PRJ_PROJECT_TYPE_DEFAULT_SUBJECT_ID on erp_prj_project_type (default_subject_id) ;
CREATE TABLE erp_prj_activity_type(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  name VARCHAR(200) NOT NULL ,
  cost_rate NUMERIC(20,4)  ,
  subject_id INT8  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_activity_type primary key (id)
);

create index IDX_PRJ_ACTIVITY_TYPE_SUBJECT_ID on erp_prj_activity_type (subject_id) ;
CREATE TABLE erp_prj_project(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  name VARCHAR(200) NOT NULL ,
  org_id INT8  ,
  project_type_id INT8  ,
  customer_id INT8  ,
  currency_id INT8  ,
  start_date DATE  ,
  end_date DATE  ,
  budget NUMERIC(20,4) default 0   ,
  committed_cost NUMERIC(20,4) default 0   ,
  actual_cost NUMERIC(20,4) default 0   ,
  billed_amount NUMERIC(20,4) default 0   ,
  status VARCHAR(20) NOT NULL ,
  manager_id INT8  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_project primary key (id)
);

create index IDX_PRJ_PROJECT_ORG_STATUS on erp_prj_project (org_id,status) ;
create index IDX_PRJ_PROJECT_PROJECT_TYPE_ID on erp_prj_project (project_type_id) ;
create index IDX_PRJ_PROJECT_CUSTOMER_ID on erp_prj_project (customer_id) ;
create index IDX_PRJ_PROJECT_CURRENCY_ID on erp_prj_project (currency_id) ;
create index IDX_PRJ_PROJECT_MANAGER_ID on erp_prj_project (manager_id) ;
CREATE TABLE erp_prj_task(
  id INT8 NOT NULL ,
  project_id INT8 NOT NULL ,
  parent_task_id INT8  ,
  title VARCHAR(200) NOT NULL ,
  assignee_id INT8  ,
  planned_start_date DATE  ,
  planned_end_date DATE  ,
  actual_start_date DATE  ,
  actual_end_date DATE  ,
  estimated_hours NUMERIC(10,2)  ,
  actual_hours NUMERIC(10,2)  ,
  depends_on_id INT8  ,
  status VARCHAR(20) NOT NULL ,
  priority VARCHAR(20)  ,
  block_reason VARCHAR(500)  ,
  sort_num INT4  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_task primary key (id)
);

create index IDX_PRJ_TASK_STATUS on erp_prj_task (status) ;
create index IDX_PRJ_TASK_PROJECT_ID on erp_prj_task (project_id) ;
create index IDX_PRJ_TASK_PARENT_TASK_ID on erp_prj_task (parent_task_id) ;
create index IDX_PRJ_TASK_ASSIGNEE_ID on erp_prj_task (assignee_id) ;
create index IDX_PRJ_TASK_DEPENDS_ON_ID on erp_prj_task (depends_on_id) ;
CREATE TABLE erp_prj_project_user(
  id INT8 NOT NULL ,
  project_id INT8 NOT NULL ,
  user_id INT8 NOT NULL ,
  role VARCHAR(50)  ,
  start_date DATE  ,
  end_date DATE  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  cost_rate NUMERIC(20,4)  ,
  constraint PK_erp_prj_project_user primary key (id)
);

create index IDX_PRJ_PROJECT_USER_PROJECT_ID on erp_prj_project_user (project_id) ;
create index IDX_PRJ_PROJECT_USER_USER_ID on erp_prj_project_user (user_id) ;
CREATE TABLE erp_prj_budget(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  project_id INT8 NOT NULL ,
  org_id INT8  ,
  business_date DATE NOT NULL ,
  currency_id INT8  ,
  total_amount NUMERIC(20,4) default 0   ,
  doc_status VARCHAR(20) NOT NULL ,
  approve_status VARCHAR(20) NOT NULL ,
  approved_by VARCHAR(36)  ,
  approved_at TIMESTAMP  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_budget primary key (id)
);

create index IDX_PRJ_BUDGET_ORG_DOC_STATUS on erp_prj_budget (org_id,doc_status) ;
create index IDX_PRJ_BUDGET_ORG_BUSINESS_DATE on erp_prj_budget (org_id,business_date) ;
create index IDX_PRJ_BUDGET_PROJECT_ID on erp_prj_budget (project_id) ;
create index IDX_PRJ_BUDGET_CURRENCY_ID on erp_prj_budget (currency_id) ;
CREATE TABLE erp_prj_cost_collection(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  project_id INT8 NOT NULL ,
  org_id INT8  ,
  business_date DATE NOT NULL ,
  currency_id INT8  ,
  total_amount NUMERIC(20,4) default 0   ,
  doc_status VARCHAR(20) NOT NULL ,
  approve_status VARCHAR(20) NOT NULL ,
  approved_by VARCHAR(36)  ,
  approved_at TIMESTAMP  ,
  posted BOOLEAN default false   ,
  posted_at TIMESTAMP  ,
  posted_by VARCHAR(36)  ,
  remark VARCHAR(1000)  ,
  exchange_rate NUMERIC(20,8) default 1  NOT NULL ,
  amount_source NUMERIC(20,4) default 0   ,
  amount_functional NUMERIC(20,4) default 0   ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_cost_collection primary key (id)
);

create index IDX_PRJ_COST_COLLECTION_ORG_DOC_STATUS on erp_prj_cost_collection (org_id,doc_status) ;
create index IDX_PRJ_COST_COLLECTION_ORG_BUSINESS_DATE on erp_prj_cost_collection (org_id,business_date) ;
create index IDX_PRJ_COST_COLLECTION_PROJECT_ID on erp_prj_cost_collection (project_id) ;
create index IDX_PRJ_COST_COLLECTION_CURRENCY_ID on erp_prj_cost_collection (currency_id) ;
CREATE TABLE erp_prj_milestone(
  id INT8 NOT NULL ,
  project_id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  name VARCHAR(200) NOT NULL ,
  planned_date DATE NOT NULL ,
  actual_date DATE  ,
  billing_amount NUMERIC(20,4) default 0   ,
  is_billing_trigger BOOLEAN default false   ,
  status VARCHAR(20) NOT NULL ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_milestone primary key (id)
);

create index IDX_PRJ_MILESTONE_STATUS on erp_prj_milestone (status) ;
create index IDX_PRJ_MILESTONE_PROJECT_ID on erp_prj_milestone (project_id) ;
CREATE TABLE erp_prj_project_pnl(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  project_id INT8 NOT NULL ,
  org_id INT8  ,
  period_from DATE NOT NULL ,
  period_to DATE NOT NULL ,
  currency_id INT8  ,
  exchange_rate NUMERIC(20,8) default 1  NOT NULL ,
  amount_source NUMERIC(20,4) default 0   ,
  amount_functional NUMERIC(20,4) default 0   ,
  revenue_amount NUMERIC(20,4) default 0   ,
  cost_labor NUMERIC(20,4) default 0   ,
  cost_material NUMERIC(20,4) default 0   ,
  cost_expense NUMERIC(20,4) default 0   ,
  cost_subcontract NUMERIC(20,4) default 0   ,
  total_cost NUMERIC(20,4) default 0   ,
  gross_profit NUMERIC(20,4) default 0   ,
  gross_margin_pct NUMERIC(10,4) default 0   ,
  committed_cost NUMERIC(20,4) default 0   ,
  budget_amount NUMERIC(20,4) default 0   ,
  forecast_complete_cost NUMERIC(20,4) default 0   ,
  calc_status VARCHAR(20) NOT NULL ,
  doc_status VARCHAR(20) NOT NULL ,
  approve_status VARCHAR(20) NOT NULL ,
  posted BOOLEAN default false   ,
  posted_at TIMESTAMP  ,
  posted_by VARCHAR(36)  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_project_pnl primary key (id)
);

create index IDX_PRJ_PROJECT_PNL_PROJECT_PERIOD on erp_prj_project_pnl (project_id,period_from,period_to) ;
create index IDX_PRJ_PROJECT_PNL_ORG_CALC_STATUS on erp_prj_project_pnl (org_id,calc_status) ;
CREATE TABLE erp_prj_timesheet(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  org_id INT8  ,
  project_id INT8 NOT NULL ,
  task_id INT8  ,
  user_id INT8 NOT NULL ,
  work_date DATE NOT NULL ,
  hours NUMERIC(10,2) NOT NULL ,
  activity_type_id INT8  ,
  currency_id INT8  ,
  cost_rate NUMERIC(20,4)  ,
  cost_amount NUMERIC(20,4)  ,
  status VARCHAR(20) NOT NULL ,
  posted BOOLEAN default false   ,
  posted_at TIMESTAMP  ,
  posted_by VARCHAR(36)  ,
  approved_by VARCHAR(36)  ,
  approved_at TIMESTAMP  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_timesheet primary key (id)
);

create index IDX_PRJ_TIMESHEET_ORG_STATUS on erp_prj_timesheet (org_id,status) ;
create index IDX_PRJ_TIMESHEET_PROJECT_ID on erp_prj_timesheet (project_id) ;
create index IDX_PRJ_TIMESHEET_TASK_ID on erp_prj_timesheet (task_id) ;
create index IDX_PRJ_TIMESHEET_USER_ID on erp_prj_timesheet (user_id) ;
create index IDX_PRJ_TIMESHEET_ACTIVITY_TYPE_ID on erp_prj_timesheet (activity_type_id) ;
create index IDX_PRJ_TIMESHEET_CURRENCY_ID on erp_prj_timesheet (currency_id) ;
CREATE TABLE erp_prj_budget_line(
  id INT8 NOT NULL ,
  budget_id INT8 NOT NULL ,
  line_no INT4 NOT NULL ,
  cost_category VARCHAR(50) NOT NULL ,
  subject_id INT8  ,
  task_id INT8  ,
  planned_amount NUMERIC(20,4) NOT NULL ,
  committed_amount NUMERIC(20,4) default 0   ,
  actual_amount NUMERIC(20,4) default 0   ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_budget_line primary key (id)
);

create index IDX_PRJ_BUDGET_LINE_BUDGET_ID on erp_prj_budget_line (budget_id) ;
create index IDX_PRJ_BUDGET_LINE_SUBJECT_ID on erp_prj_budget_line (subject_id) ;
create index IDX_PRJ_BUDGET_LINE_TASK_ID on erp_prj_budget_line (task_id) ;
CREATE TABLE erp_prj_cost_collection_line(
  id INT8 NOT NULL ,
  cost_collection_id INT8 NOT NULL ,
  line_no INT4 NOT NULL ,
  cost_category VARCHAR(50) NOT NULL ,
  source_bill_type VARCHAR(50)  ,
  source_bill_code VARCHAR(50)  ,
  subject_id INT8  ,
  task_id INT8  ,
  amount NUMERIC(20,4) NOT NULL ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_cost_collection_line primary key (id)
);

create index IDX_PRJ_COST_COLLECTION_LINE_COST_COLLECTION_ID on erp_prj_cost_collection_line (cost_collection_id) ;
create index IDX_PRJ_COST_COLLECTION_LINE_SUBJECT_ID on erp_prj_cost_collection_line (subject_id) ;
create index IDX_PRJ_COST_COLLECTION_LINE_TASK_ID on erp_prj_cost_collection_line (task_id) ;
CREATE TABLE erp_prj_billing(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  project_id INT8 NOT NULL ,
  org_id INT8  ,
  customer_id INT8 NOT NULL ,
  milestone_id INT8  ,
  business_date DATE NOT NULL ,
  currency_id INT8  ,
  exchange_rate NUMERIC(20,8) default 1   ,
  total_amount NUMERIC(20,4) default 0   ,
  doc_status VARCHAR(20) NOT NULL ,
  approve_status VARCHAR(20) NOT NULL ,
  approved_by VARCHAR(36)  ,
  approved_at TIMESTAMP  ,
  posted BOOLEAN default false   ,
  posted_at TIMESTAMP  ,
  posted_by VARCHAR(36)  ,
  remark VARCHAR(1000)  ,
  amount_source NUMERIC(20,4) default 0   ,
  amount_functional NUMERIC(20,4) default 0   ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_billing primary key (id)
);

create index IDX_PRJ_BILLING_ORG_DOC_STATUS on erp_prj_billing (org_id,doc_status) ;
create index IDX_PRJ_BILLING_ORG_BUSINESS_DATE on erp_prj_billing (org_id,business_date) ;
create index IDX_PRJ_BILLING_PROJECT_ID on erp_prj_billing (project_id) ;
create index IDX_PRJ_BILLING_CUSTOMER_ID on erp_prj_billing (customer_id) ;
create index IDX_PRJ_BILLING_MILESTONE_ID on erp_prj_billing (milestone_id) ;
create index IDX_PRJ_BILLING_CURRENCY_ID on erp_prj_billing (currency_id) ;
CREATE TABLE erp_prj_project_settlement(
  id INT8 NOT NULL ,
  code VARCHAR(50) NOT NULL ,
  project_id INT8 NOT NULL ,
  org_id INT8  ,
  customer_id INT8  ,
  business_date DATE NOT NULL ,
  settlement_type VARCHAR(20) NOT NULL ,
  pnl_snapshot_id INT8  ,
  currency_id INT8  ,
  exchange_rate NUMERIC(20,8) default 1  NOT NULL ,
  amount_source NUMERIC(20,4) default 0   ,
  amount_functional NUMERIC(20,4) default 0   ,
  final_revenue NUMERIC(20,4) default 0   ,
  final_cost NUMERIC(20,4) default 0   ,
  final_profit NUMERIC(20,4) default 0   ,
  retention_amount NUMERIC(20,4) default 0   ,
  retention_due_date DATE  ,
  transfer_to_asset BOOLEAN default false   ,
  asset_card_id INT8  ,
  settlement_voucher_code VARCHAR(50)  ,
  doc_status VARCHAR(20) NOT NULL ,
  approve_status VARCHAR(20) NOT NULL ,
  approved_by VARCHAR(36)  ,
  approved_at TIMESTAMP  ,
  posted BOOLEAN default false   ,
  posted_at TIMESTAMP  ,
  posted_by VARCHAR(36)  ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_project_settlement primary key (id)
);

create index IDX_PRJ_PROJECT_SETTLEMENT_ORG_DOC_STATUS on erp_prj_project_settlement (org_id,doc_status) ;
create index IDX_PRJ_PROJECT_SETTLEMENT_PROJECT_ID on erp_prj_project_settlement (project_id) ;
create index IDX_PRJ_PROJECT_SETTLEMENT_CUSTOMER_ID on erp_prj_project_settlement (customer_id) ;
create index IDX_PRJ_PROJECT_SETTLEMENT_SETTLEMENT_TYPE on erp_prj_project_settlement (settlement_type) ;
create index IDX_PRJ_PROJECT_SETTLEMENT_ASSET_CARD_ID on erp_prj_project_settlement (asset_card_id) ;
CREATE TABLE erp_prj_billing_line(
  id INT8 NOT NULL ,
  billing_id INT8 NOT NULL ,
  line_no INT4 NOT NULL ,
  cost_category VARCHAR(50)  ,
  task_id INT8  ,
  subject_id INT8  ,
  amount NUMERIC(20,4) NOT NULL ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_billing_line primary key (id)
);

create index IDX_PRJ_BILLING_LINE_BILLING_ID on erp_prj_billing_line (billing_id) ;
create index IDX_PRJ_BILLING_LINE_TASK_ID on erp_prj_billing_line (task_id) ;
create index IDX_PRJ_BILLING_LINE_SUBJECT_ID on erp_prj_billing_line (subject_id) ;
CREATE TABLE erp_prj_project_settlement_line(
  id INT8 NOT NULL ,
  settlement_id INT8 NOT NULL ,
  line_no INT4 NOT NULL ,
  line_type VARCHAR(50) NOT NULL ,
  source_bill_type VARCHAR(50)  ,
  source_bill_code VARCHAR(50)  ,
  subject_id INT8  ,
  amount NUMERIC(20,4) NOT NULL ,
  remark VARCHAR(1000)  ,
  del_version INT8 default 0  NOT NULL ,
  version INT4 default 0  NOT NULL ,
  created_by VARCHAR(50) NOT NULL ,
  create_time TIMESTAMP NOT NULL ,
  updated_by VARCHAR(50) NOT NULL ,
  update_time TIMESTAMP NOT NULL ,
  constraint PK_erp_prj_project_settlement_line primary key (id)
);

create index IDX_PRJ_PROJECT_SETTLEMENT_LINE_SETTLEMENT_ID on erp_prj_project_settlement_line (settlement_id) ;
create index IDX_PRJ_PROJECT_SETTLEMENT_LINE_SUBJECT_ID on erp_prj_project_settlement_line (subject_id) ;

      COMMENT ON TABLE erp_md_employee IS '职员';
                
      COMMENT ON TABLE erp_md_currency IS '币种';
                
      COMMENT ON TABLE erp_md_partner IS '往来单位';
                
      COMMENT ON TABLE erp_md_organization IS '组织';
                
      COMMENT ON TABLE erp_md_subject IS '会计科目';
                
      COMMENT ON TABLE erp_prj_role IS '项目角色';
                
      COMMENT ON COLUMN erp_prj_role.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_role.code IS '角色编码';
                    
      COMMENT ON COLUMN erp_prj_role.name IS '角色名称';
                    
      COMMENT ON COLUMN erp_prj_role.cost_rate IS '成本费率';
                    
      COMMENT ON COLUMN erp_prj_role.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_role.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_role.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_role.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_role.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_role.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_role.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_project_type IS '项目类型';
                
      COMMENT ON COLUMN erp_prj_project_type.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_project_type.code IS '类型编码';
                    
      COMMENT ON COLUMN erp_prj_project_type.name IS '类型名称';
                    
      COMMENT ON COLUMN erp_prj_project_type.default_subject_id IS '默认科目';
                    
      COMMENT ON COLUMN erp_prj_project_type.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_project_type.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_project_type.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_project_type.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_project_type.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_project_type.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_project_type.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_activity_type IS '活动类型';
                
      COMMENT ON COLUMN erp_prj_activity_type.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_activity_type.code IS '类型编码';
                    
      COMMENT ON COLUMN erp_prj_activity_type.name IS '类型名称';
                    
      COMMENT ON COLUMN erp_prj_activity_type.cost_rate IS '成本费率';
                    
      COMMENT ON COLUMN erp_prj_activity_type.subject_id IS '科目';
                    
      COMMENT ON COLUMN erp_prj_activity_type.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_activity_type.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_activity_type.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_activity_type.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_activity_type.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_activity_type.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_activity_type.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_project IS '项目';
                
      COMMENT ON COLUMN erp_prj_project.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_project.code IS '项目编码';
                    
      COMMENT ON COLUMN erp_prj_project.name IS '项目名称';
                    
      COMMENT ON COLUMN erp_prj_project.org_id IS '业务组织';
                    
      COMMENT ON COLUMN erp_prj_project.project_type_id IS '项目类型';
                    
      COMMENT ON COLUMN erp_prj_project.customer_id IS '客户';
                    
      COMMENT ON COLUMN erp_prj_project.currency_id IS '币种';
                    
      COMMENT ON COLUMN erp_prj_project.start_date IS '开始日期';
                    
      COMMENT ON COLUMN erp_prj_project.end_date IS '结束日期';
                    
      COMMENT ON COLUMN erp_prj_project.budget IS '预算总额';
                    
      COMMENT ON COLUMN erp_prj_project.committed_cost IS '已承诺成本';
                    
      COMMENT ON COLUMN erp_prj_project.actual_cost IS '实际成本';
                    
      COMMENT ON COLUMN erp_prj_project.billed_amount IS '已开票金额';
                    
      COMMENT ON COLUMN erp_prj_project.status IS '状态';
                    
      COMMENT ON COLUMN erp_prj_project.manager_id IS '项目经理(职员)';
                    
      COMMENT ON COLUMN erp_prj_project.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_project.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_project.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_project.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_project.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_project.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_project.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_task IS '任务';
                
      COMMENT ON COLUMN erp_prj_task.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_task.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_task.parent_task_id IS '父任务';
                    
      COMMENT ON COLUMN erp_prj_task.title IS '任务标题';
                    
      COMMENT ON COLUMN erp_prj_task.assignee_id IS '负责人';
                    
      COMMENT ON COLUMN erp_prj_task.planned_start_date IS '计划开始日期';
                    
      COMMENT ON COLUMN erp_prj_task.planned_end_date IS '计划结束日期';
                    
      COMMENT ON COLUMN erp_prj_task.actual_start_date IS '实际开始日期';
                    
      COMMENT ON COLUMN erp_prj_task.actual_end_date IS '实际结束日期';
                    
      COMMENT ON COLUMN erp_prj_task.estimated_hours IS '预估工时';
                    
      COMMENT ON COLUMN erp_prj_task.actual_hours IS '实际工时';
                    
      COMMENT ON COLUMN erp_prj_task.depends_on_id IS '依赖任务';
                    
      COMMENT ON COLUMN erp_prj_task.status IS '状态';
                    
      COMMENT ON COLUMN erp_prj_task.priority IS '优先级';
                    
      COMMENT ON COLUMN erp_prj_task.block_reason IS '阻塞原因';
                    
      COMMENT ON COLUMN erp_prj_task.sort_num IS '排序号';
                    
      COMMENT ON COLUMN erp_prj_task.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_task.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_task.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_task.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_task.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_task.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_task.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_project_user IS '项目成员';
                
      COMMENT ON COLUMN erp_prj_project_user.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_project_user.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_project_user.user_id IS '用户';
                    
      COMMENT ON COLUMN erp_prj_project_user.role IS '角色';
                    
      COMMENT ON COLUMN erp_prj_project_user.start_date IS '加入日期';
                    
      COMMENT ON COLUMN erp_prj_project_user.end_date IS '退出日期';
                    
      COMMENT ON COLUMN erp_prj_project_user.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_project_user.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_project_user.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_project_user.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_project_user.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_project_user.update_time IS '修改时间';
                    
      COMMENT ON COLUMN erp_prj_project_user.cost_rate IS '成本费率';
                    
      COMMENT ON TABLE erp_prj_budget IS '项目预算';
                
      COMMENT ON COLUMN erp_prj_budget.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_budget.code IS '单号';
                    
      COMMENT ON COLUMN erp_prj_budget.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_budget.org_id IS '业务组织';
                    
      COMMENT ON COLUMN erp_prj_budget.business_date IS '预算日期';
                    
      COMMENT ON COLUMN erp_prj_budget.currency_id IS '币种';
                    
      COMMENT ON COLUMN erp_prj_budget.total_amount IS '预算总额';
                    
      COMMENT ON COLUMN erp_prj_budget.doc_status IS '单据状态';
                    
      COMMENT ON COLUMN erp_prj_budget.approve_status IS '审核状态';
                    
      COMMENT ON COLUMN erp_prj_budget.approved_by IS '审核人';
                    
      COMMENT ON COLUMN erp_prj_budget.approved_at IS '审核时间';
                    
      COMMENT ON COLUMN erp_prj_budget.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_budget.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_budget.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_budget.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_budget.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_budget.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_budget.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_cost_collection IS '项目成本归集';
                
      COMMENT ON COLUMN erp_prj_cost_collection.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.code IS '单号';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.org_id IS '业务组织';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.business_date IS '归集日期';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.currency_id IS '币种';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.total_amount IS '归集金额合计';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.doc_status IS '单据状态';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.approve_status IS '审核状态';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.approved_by IS '审核人';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.approved_at IS '审核时间';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.posted IS '已过账(已转成本凭证)';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.posted_at IS '过账时间';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.posted_by IS '过账人';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.exchange_rate IS '汇率';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.amount_source IS '源币种金额';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.amount_functional IS '本位币金额';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_cost_collection.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_milestone IS '项目里程碑';
                
      COMMENT ON COLUMN erp_prj_milestone.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_milestone.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_milestone.code IS '编码';
                    
      COMMENT ON COLUMN erp_prj_milestone.name IS '里程碑名称';
                    
      COMMENT ON COLUMN erp_prj_milestone.planned_date IS '计划完成日期';
                    
      COMMENT ON COLUMN erp_prj_milestone.actual_date IS '实际完成日期';
                    
      COMMENT ON COLUMN erp_prj_milestone.billing_amount IS '应结算金额';
                    
      COMMENT ON COLUMN erp_prj_milestone.is_billing_trigger IS '是否触发开票节点';
                    
      COMMENT ON COLUMN erp_prj_milestone.status IS '状态';
                    
      COMMENT ON COLUMN erp_prj_milestone.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_milestone.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_milestone.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_milestone.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_milestone.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_milestone.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_milestone.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_project_pnl IS '项目损益汇总';
                
      COMMENT ON COLUMN erp_prj_project_pnl.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.code IS '单号';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.org_id IS '业务组织';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.period_from IS '汇总期间起';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.period_to IS '汇总期间止';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.currency_id IS '币种';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.exchange_rate IS '汇率';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.amount_source IS '源币种金额';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.amount_functional IS '本位币金额';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.revenue_amount IS '收入合计';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.cost_labor IS '人工成本';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.cost_material IS '物料成本';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.cost_expense IS '费用成本';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.cost_subcontract IS '分包成本';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.total_cost IS '成本合计';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.gross_profit IS '毛利';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.gross_margin_pct IS '毛利率%';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.committed_cost IS '已承诺成本';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.budget_amount IS '预算';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.forecast_complete_cost IS '完工预测成本(EAC)';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.calc_status IS '计算状态';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.doc_status IS '单据状态';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.approve_status IS '审核状态';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.posted IS '已过账';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.posted_at IS '过账时间';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.posted_by IS '过账人';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_project_pnl.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_timesheet IS '工时记录';
                
      COMMENT ON COLUMN erp_prj_timesheet.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_timesheet.code IS '单号';
                    
      COMMENT ON COLUMN erp_prj_timesheet.org_id IS '业务组织';
                    
      COMMENT ON COLUMN erp_prj_timesheet.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_timesheet.task_id IS '任务';
                    
      COMMENT ON COLUMN erp_prj_timesheet.user_id IS '用户(职员)';
                    
      COMMENT ON COLUMN erp_prj_timesheet.work_date IS '工作日期';
                    
      COMMENT ON COLUMN erp_prj_timesheet.hours IS '工时';
                    
      COMMENT ON COLUMN erp_prj_timesheet.activity_type_id IS '活动类型';
                    
      COMMENT ON COLUMN erp_prj_timesheet.currency_id IS '币种';
                    
      COMMENT ON COLUMN erp_prj_timesheet.cost_rate IS '成本费率';
                    
      COMMENT ON COLUMN erp_prj_timesheet.cost_amount IS '成本金额';
                    
      COMMENT ON COLUMN erp_prj_timesheet.status IS '状态';
                    
      COMMENT ON COLUMN erp_prj_timesheet.posted IS '已过账(已转成本凭证)';
                    
      COMMENT ON COLUMN erp_prj_timesheet.posted_at IS '过账时间';
                    
      COMMENT ON COLUMN erp_prj_timesheet.posted_by IS '过账人';
                    
      COMMENT ON COLUMN erp_prj_timesheet.approved_by IS '审批人';
                    
      COMMENT ON COLUMN erp_prj_timesheet.approved_at IS '审批时间';
                    
      COMMENT ON COLUMN erp_prj_timesheet.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_timesheet.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_timesheet.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_timesheet.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_timesheet.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_timesheet.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_timesheet.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_budget_line IS '项目预算行';
                
      COMMENT ON COLUMN erp_prj_budget_line.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_budget_line.budget_id IS '预算ID';
                    
      COMMENT ON COLUMN erp_prj_budget_line.line_no IS '行号';
                    
      COMMENT ON COLUMN erp_prj_budget_line.cost_category IS '成本类别(人工/材料/费用/分包)';
                    
      COMMENT ON COLUMN erp_prj_budget_line.subject_id IS '科目';
                    
      COMMENT ON COLUMN erp_prj_budget_line.task_id IS '任务';
                    
      COMMENT ON COLUMN erp_prj_budget_line.planned_amount IS '预算金额';
                    
      COMMENT ON COLUMN erp_prj_budget_line.committed_amount IS '已承诺金额';
                    
      COMMENT ON COLUMN erp_prj_budget_line.actual_amount IS '实际金额';
                    
      COMMENT ON COLUMN erp_prj_budget_line.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_budget_line.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_budget_line.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_budget_line.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_budget_line.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_budget_line.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_budget_line.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_cost_collection_line IS '项目成本归集行';
                
      COMMENT ON COLUMN erp_prj_cost_collection_line.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.cost_collection_id IS '归集单ID';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.line_no IS '行号';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.cost_category IS '成本类别(人工/材料/费用/分包)';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.source_bill_type IS '来源单据类型(TIMESHEET/PURCHASE/EXPENSE)';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.source_bill_code IS '来源单据号';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.subject_id IS '科目';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.task_id IS '任务';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.amount IS '金额';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_cost_collection_line.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_billing IS '项目开票';
                
      COMMENT ON COLUMN erp_prj_billing.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_billing.code IS '单号';
                    
      COMMENT ON COLUMN erp_prj_billing.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_billing.org_id IS '业务组织';
                    
      COMMENT ON COLUMN erp_prj_billing.customer_id IS '客户';
                    
      COMMENT ON COLUMN erp_prj_billing.milestone_id IS '关联里程碑';
                    
      COMMENT ON COLUMN erp_prj_billing.business_date IS '开票日期';
                    
      COMMENT ON COLUMN erp_prj_billing.currency_id IS '币种';
                    
      COMMENT ON COLUMN erp_prj_billing.exchange_rate IS '汇率';
                    
      COMMENT ON COLUMN erp_prj_billing.total_amount IS '开票金额';
                    
      COMMENT ON COLUMN erp_prj_billing.doc_status IS '单据状态';
                    
      COMMENT ON COLUMN erp_prj_billing.approve_status IS '审核状态';
                    
      COMMENT ON COLUMN erp_prj_billing.approved_by IS '审核人';
                    
      COMMENT ON COLUMN erp_prj_billing.approved_at IS '审核时间';
                    
      COMMENT ON COLUMN erp_prj_billing.posted IS '已过账';
                    
      COMMENT ON COLUMN erp_prj_billing.posted_at IS '过账时间';
                    
      COMMENT ON COLUMN erp_prj_billing.posted_by IS '过账人';
                    
      COMMENT ON COLUMN erp_prj_billing.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_billing.amount_source IS '源币种金额';
                    
      COMMENT ON COLUMN erp_prj_billing.amount_functional IS '本位币金额';
                    
      COMMENT ON COLUMN erp_prj_billing.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_billing.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_billing.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_billing.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_billing.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_billing.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_project_settlement IS '项目结算单';
                
      COMMENT ON COLUMN erp_prj_project_settlement.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.code IS '单号';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.project_id IS '项目';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.org_id IS '业务组织';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.customer_id IS '客户';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.business_date IS '结算日期';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.settlement_type IS '结算类型';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.pnl_snapshot_id IS '关联损益汇总';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.currency_id IS '币种';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.exchange_rate IS '汇率';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.amount_source IS '源币种金额';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.amount_functional IS '本位币金额';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.final_revenue IS '最终结算收入';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.final_cost IS '最终结算成本';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.final_profit IS '最终损益';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.retention_amount IS '质保金/保留款';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.retention_due_date IS '质保金到期';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.transfer_to_asset IS '是否转固定资产';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.asset_card_id IS '转固资产卡片';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.settlement_voucher_code IS '结算凭证号';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.doc_status IS '单据状态';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.approve_status IS '审核状态';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.approved_by IS '审核人';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.approved_at IS '审核时间';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.posted IS '已过账';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.posted_at IS '过账时间';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.posted_by IS '过账人';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_project_settlement.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_billing_line IS '项目开票行';
                
      COMMENT ON COLUMN erp_prj_billing_line.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_billing_line.billing_id IS '开票单ID';
                    
      COMMENT ON COLUMN erp_prj_billing_line.line_no IS '行号';
                    
      COMMENT ON COLUMN erp_prj_billing_line.cost_category IS '成本类别';
                    
      COMMENT ON COLUMN erp_prj_billing_line.task_id IS '任务';
                    
      COMMENT ON COLUMN erp_prj_billing_line.subject_id IS '科目';
                    
      COMMENT ON COLUMN erp_prj_billing_line.amount IS '金额';
                    
      COMMENT ON COLUMN erp_prj_billing_line.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_billing_line.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_billing_line.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_billing_line.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_billing_line.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_billing_line.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_billing_line.update_time IS '修改时间';
                    
      COMMENT ON TABLE erp_prj_project_settlement_line IS '项目结算明细';
                
      COMMENT ON COLUMN erp_prj_project_settlement_line.id IS 'ID';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.settlement_id IS '结算单ID';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.line_no IS '行号';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.line_type IS '行类型(INCOME/COST)';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.source_bill_type IS '来源单据类型(BILLING/COST_COLLECTION)';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.source_bill_code IS '来源单据号';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.subject_id IS '科目';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.amount IS '金额';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.remark IS '备注';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.del_version IS '逻辑删除版本';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.version IS '数据版本';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.created_by IS '创建人';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.create_time IS '创建时间';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.updated_by IS '修改人';
                    
      COMMENT ON COLUMN erp_prj_project_settlement_line.update_time IS '修改时间';
                    
