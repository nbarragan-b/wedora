/**
 * Tipos de la base de datos.
 *
 * Escritos a mano a partir de supabase/migrations. Cuando tengas Supabase local
 * corriendo, reemplazalos por los generados:  npm run db:types
 */

type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: [];
};

type View<Row> = { Row: Row; Relationships: [] };

export type Currency = 'USD' | 'UYU';
export type MemberRole = 'couple' | 'planner';
export type VendorStage = 'quoting' | 'hired' | 'discarded';
export type VendorStatus = 'quoting' | 'hired' | 'deposit_paid' | 'paid' | 'discarded';
export type PaymentKind = 'deposit' | 'installment' | 'balance';
export type Side = 'a' | 'b' | 'both';
export type Menu = 'standard' | 'vegetarian' | 'vegan' | 'celiac' | 'kids' | 'other';
export type TaskStage = '12m' | '9m' | '6m' | '3m' | '1m' | '1w';
export type Assignee = 'couple' | 'a' | 'b' | 'planner' | 'all';
export type TableShape = 'round' | 'rect' | 'square';
export type SongMoment =
  | 'ceremony'
  | 'entrance'
  | 'waltz'
  | 'first_dance'
  | 'party'
  | 'cake'
  | 'closing'
  | 'do_not_play';

export type Wedding = {
  id: string;
  partner_a_name: string;
  partner_b_name: string | null;
  wedding_date: string | null;
  venue: string | null;
  expected_guests: number | null;
  budget_total: number | null;
  currency: Currency;
  usd_rate: number | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type Member = {
  wedding_id: string;
  user_id: string;
  role: MemberRole;
  display_name: string;
  created_at: string;
};

export type Invitation = {
  id: string;
  wedding_id: string;
  email: string;
  role: MemberRole;
  display_name: string | null;
  invited_by: string;
  created_at: string;
  accepted_at: string | null;
};

export type Category = {
  id: string;
  wedding_id: string;
  name: string;
  required: boolean;
  budget_estimate: number | null;
  position: number;
};

export type Vendor = {
  id: string;
  wedding_id: string;
  category_id: string | null;
  name: string;
  stage: VendorStage;
  total_amount: number | null;
  currency: Currency;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  website: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Payment = {
  id: string;
  wedding_id: string;
  vendor_id: string;
  kind: PaymentKind;
  amount: number;
  due_date: string | null;
  paid_at: string | null;
  method: string | null;
  receipt_path: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type VendorBalance = {
  vendor_id: string;
  wedding_id: string;
  currency: Currency;
  total: number | null;
  paid: number;
  remaining: number | null;
  scheduled_unpaid: number;
  next_due_date: string | null;
  status: VendorStatus;
};

export type CategoryStatus = {
  category_id: string;
  wedding_id: string;
  name: string;
  required: boolean;
  budget_estimate: number | null;
  position: number;
  hired_count: number;
  quoting_count: number;
  missing: boolean;
};

export type Household = {
  id: string;
  wedding_id: string;
  name: string;
  side: Side;
  group_name: string | null;
  rsvp_token: string;
  responded_at: string | null;
  phone: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Guest = {
  id: string;
  wedding_id: string;
  household_id: string;
  name: string;
  is_child: boolean;
  attending: boolean | null;
  menu: Menu;
  dietary_notes: string | null;
  table_id: string | null;
  position: number;
  created_at: string;
  updated_at: string;
};

export type FloorPlan = {
  id: string;
  wedding_id: string;
  name: string;
  image_path: string | null;
  image_width: number | null;
  image_height: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type SeatingTable = {
  id: string;
  wedding_id: string;
  floor_plan_id: string | null;
  label: string;
  shape: TableShape;
  capacity: number;
  is_head: boolean;
  x: number | null;
  y: number | null;
  rotation: number;
  created_at: string;
  updated_at: string;
};

export type SeatingRule = {
  id: string;
  wedding_id: string;
  guest_a: string;
  guest_b: string;
  kind: 'together' | 'apart';
  created_at: string;
};

export type Task = {
  id: string;
  wedding_id: string;
  title: string;
  stage: TaskStage;
  due_date: string | null;
  assignee: Assignee;
  done_at: string | null;
  notes: string | null;
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TimelineItem = {
  id: string;
  wedding_id: string;
  starts_at: string;
  after_midnight: boolean;
  title: string;
  details: string | null;
  owner: string | null;
  created_at: string;
  updated_at: string;
};

export type Song = {
  id: string;
  wedding_id: string;
  moment: SongMoment;
  title: string | null;
  artist: string | null;
  url: string | null;
  notes: string | null;
  position: number;
  created_at: string;
  updated_at: string;
};

export type ActivityLog = {
  id: number;
  wedding_id: string;
  actor: string | null;
  table_name: string;
  row_id: string | null;
  action: 'insert' | 'update' | 'delete';
  changes: Record<string, unknown> | null;
  at: string;
};

export type RsvpGuest = Pick<Guest, 'id' | 'name' | 'is_child' | 'attending' | 'menu' | 'dietary_notes'>;
export type RsvpData = {
  household: string;
  responded_at: string | null;
  wedding: Pick<Wedding, 'partner_a_name' | 'partner_b_name' | 'wedding_date' | 'venue'>;
  guests: RsvpGuest[];
};

export type Database = {
  public: {
    Tables: {
      weddings: Table<Wedding, 'partner_a_name'>;
      members: Table<Member, 'wedding_id' | 'user_id' | 'role' | 'display_name'>;
      invitations: Table<Invitation, 'wedding_id' | 'email' | 'role'>;
      categories: Table<Category, 'wedding_id' | 'name'>;
      vendors: Table<Vendor, 'wedding_id' | 'name'>;
      payments: Table<Payment, 'wedding_id' | 'vendor_id' | 'amount'>;
      households: Table<Household, 'wedding_id' | 'name'>;
      guests: Table<Guest, 'wedding_id' | 'household_id' | 'name'>;
      floor_plans: Table<FloorPlan, 'wedding_id'>;
      seating_tables: Table<SeatingTable, 'wedding_id' | 'label'>;
      seating_rules: Table<SeatingRule, 'wedding_id' | 'guest_a' | 'guest_b' | 'kind'>;
      tasks: Table<Task, 'wedding_id' | 'title'>;
      timeline_items: Table<TimelineItem, 'wedding_id' | 'starts_at' | 'title'>;
      songs: Table<Song, 'wedding_id'>;
      activity_log: Table<ActivityLog, 'wedding_id' | 'table_name' | 'action'>;
    };
    Views: {
      vendor_balances: View<VendorBalance>;
      category_status: View<CategoryStatus>;
    };
    Functions: {
      create_wedding: {
        Args: {
          p_partner_a_name: string;
          p_partner_b_name?: string | null;
          p_wedding_date?: string | null;
          p_venue?: string | null;
          p_expected_guests?: number | null;
          p_display_name?: string | null;
        };
        Returns: string;
      };
      invite_member: {
        Args: { p_wedding: string; p_email: string; p_role: MemberRole; p_display_name?: string | null };
        Returns: string;
      };
      claim_invitations: { Args: Record<PropertyKey, never>; Returns: number };
      rsvp_get: { Args: { p_token: string }; Returns: RsvpData | null };
      rsvp_submit: {
        Args: {
          p_token: string;
          p_answers: { id: string; attending: boolean | null; menu?: Menu; dietary_notes?: string | null }[];
        };
        Returns: undefined;
      };
      is_member: { Args: { p_wedding: string }; Returns: boolean };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
