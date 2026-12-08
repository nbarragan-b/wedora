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
export type FxMode = 'auto' | 'manual';
export type FxSide = 'buy' | 'sell';
export type MemberRole = 'couple' | 'planner';
export type VendorStage = 'quoting' | 'hired' | 'discarded';
export type VendorKind = 'vendor' | 'own';
/** total = un precio por todo · per_person = precio por persona × invitados (catering). */
export type PriceBasis = 'total' | 'per_person';
/** Con qué invitados se calcula un precio por persona: los previstos o los confirmados. */
export type GuestBasis = 'expected' | 'confirmed';
/** included = el precio ya incluye IVA · plus = hay que sumarlo · none = no cobra IVA. */
export type VatMode = 'included' | 'plus' | 'none';
export type CategoryNeed = 'needed' | 'optional' | 'not_needed';
/** hired = Reservado (con o sin seña). Lo que resta se muestra aparte. */
export type VendorStatus = 'quoting' | 'hired' | 'paid' | 'discarded';
export type PaymentKind = 'deposit' | 'installment' | 'balance';
export type Side = 'a' | 'b' | 'both';
export type Menu = 'standard' | 'vegetarian' | 'vegan' | 'celiac' | 'kids' | 'other';
export type TaskStage = '12m' | '9m' | '6m' | '3m' | '1m' | '1w';
/** Nombre 1, nombre 2 o la planner. Sin asignar = null. */
export type Assignee = 'a' | 'b' | 'planner';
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
  /** Tipo de cambio manual (pesos por dólar). En automático, respaldo si no hay cotización. */
  usd_rate: number | null;
  /** auto = cotización BROU de exchange_rates; manual = usd_rate. */
  fx_mode: FxMode;
  fx_side: FxSide;
  fx_ebrou: boolean;
  /** Después de esta fecha (hora de Uruguay) el link de confirmación es solo de lectura. */
  rsvp_deadline: string | null;
  /** Cupos opcionales de invitados de cada lado (nombre 1 y nombre 2). */
  guest_quota_a: number | null;
  guest_quota_b: number | null;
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
  need: CategoryNeed;
  budget_estimate: number | null;
  position: number;
  created_at: string;
  updated_at: string;
};

export type Vendor = {
  id: string;
  wedding_id: string;
  category_id: string | null;
  name: string;
  /** own = "Lo resolvemos nosotros": sin contacto, con monto y pagos. */
  kind: VendorKind;
  stage: VendorStage;
  price_basis: PriceBasis;
  /** Precio por persona (con price_basis = 'per_person'). */
  unit_price: number | null;
  guest_basis: GuestBasis;
  /** Cuántas personas se usaron para el precio por persona ("a 220 personas"). Lo calcula la base. */
  priced_guests: number | null;
  /** El precio tal como lo pasó el proveedor. Por persona, lo calcula la base: unit_price × priced_guests. */
  quoted_amount: number | null;
  vat_mode: VatMode;
  /** 22 (básica) o 10 (mínima: comida, hotelería). Solo cuenta si vat_mode = 'plus'. */
  vat_rate: number;
  /** Calculado en la base (trigger): siempre con IVA. No se escribe desde la app. */
  total_amount: number | null;
  currency: Currency;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  website: string | null;
  notes: string | null;
  /** "Nos gustó", de 1 a 5. */
  rating: number | null;
  /** Hasta cuándo vale el presupuesto. */
  quote_valid_until: string | null;
  /** "30% al reservar". */
  deposit_required: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Algo que incluye (o no) un presupuesto: "4 horas de cobertura", "Drone". */
export type VendorItem = {
  id: string;
  wedding_id: string;
  vendor_id: string;
  label: string;
  included: boolean;
  position: number;
  created_at: string;
};

/** El presupuesto en PDF o foto, en el bucket wedding-files (<wedding_id>/presupuestos/…). */
export type VendorFile = {
  id: string;
  wedding_id: string;
  vendor_id: string;
  path: string;
  name: string;
  uploaded_by: string | null;
  created_at: string;
};

export type Payment = {
  id: string;
  wedding_id: string;
  vendor_id: string;
  kind: PaymentKind;
  amount: number;
  due_date: string | null;
  paid_at: string | null;
  /** Pesos por dólar del día en que se pagó. Se completa solo al marcarlo pagado; se puede editar. */
  fx_rate: number | null;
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
  /** Lo pagado en la moneda de la boda, cada pago con su fx_rate. null si falta un tipo de cambio. */
  paid_converted: number | null;
  /** Lo que resta en la moneda de la boda, con la cotización de hoy. */
  remaining_converted: number | null;
};

export type ExchangeRate = {
  date: string;
  source: 'BROU' | 'BCU';
  buy: number;
  sell: number;
  ebrou_buy: number | null;
  ebrou_sell: number | null;
  fetched_at: string;
};

export type CategoryStatus = {
  category_id: string;
  wedding_id: string;
  name: string;
  need: CategoryNeed;
  budget_estimate: number | null;
  position: number;
  vendor_count: number;
  hired_count: number;
  quoting_count: number;
  /** Hay alguien contratado (o un gasto propio). */
  resolved: boolean;
  /** Hace falta y no está resuelto. */
  missing: boolean;
  /** Lo contratado, en la moneda de la boda. null si falta el tipo de cambio para sumarlo. */
  committed: number | null;
  updated_at: string;
};

export type Household = {
  id: string;
  wedding_id: string;
  name: string;
  side: Side;
  group_name: string | null;
  rsvp_token: string;
  responded_at: string | null;
  /** La familia cambió por link algo que ya había respondido. null = el equipo ya lo vio. */
  rsvp_changed_at: string | null;
  phone: string | null;
  notes: string | null;
  /** Quién la cargó. No tiene nada que ver con el lado (side). */
  created_by: string | null;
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
  /** guest = respondió por el link; team = lo cargó alguien desde la app. */
  attending_source: 'guest' | 'team' | null;
  attending_updated_at: string | null;
  attending_updated_by: string | null;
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
  assignee: Assignee | null;
  done_at: string | null;
  notes: string | null;
  position: number;
  /** De qué sugerencia salió (src/lib/taskSuggestions.ts). null = tarea propia. Una por boda. */
  suggestion_key: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Una sugerencia de tarea que descartaron: deja de sugerirse hasta que la recuperen. */
export type DismissedSuggestion = {
  wedding_id: string;
  key: string;
  dismissed_at: string;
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

/** Por lado: personas en la lista (sin los que no vienen), confirmadas y que no vienen. */
export type GuestSideTotals = {
  wedding_id: string;
  side: Side;
  listed: number;
  confirmed: number;
  declined: number;
};

export type RsvpResponse = {
  id: string;
  wedding_id: string;
  household_id: string;
  answers: Pick<Guest, 'id' | 'name' | 'attending' | 'menu' | 'dietary_notes'>[];
  created_at: string;
};

export type RsvpGuest = Pick<Guest, 'id' | 'name' | 'is_child' | 'attending' | 'menu' | 'dietary_notes'>;
export type RsvpData = {
  household: string;
  responded_at: string | null;
  /** Hay que devolverla al enviar: si cambió, otro de la familia respondió en el medio. */
  version: string;
  deadline: string | null;
  closed: boolean;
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
      vendor_items: Table<VendorItem, 'wedding_id' | 'vendor_id' | 'label'>;
      vendor_files: Table<VendorFile, 'wedding_id' | 'vendor_id' | 'path' | 'name'>;
      payments: Table<Payment, 'wedding_id' | 'vendor_id' | 'amount'>;
      households: Table<Household, 'wedding_id' | 'name' | 'side'>;
      guests: Table<Guest, 'wedding_id' | 'household_id' | 'name'>;
      floor_plans: Table<FloorPlan, 'wedding_id'>;
      seating_tables: Table<SeatingTable, 'wedding_id' | 'label'>;
      seating_rules: Table<SeatingRule, 'wedding_id' | 'guest_a' | 'guest_b' | 'kind'>;
      tasks: Table<Task, 'wedding_id' | 'title'>;
      dismissed_suggestions: Table<DismissedSuggestion, 'wedding_id' | 'key'>;
      timeline_items: Table<TimelineItem, 'wedding_id' | 'starts_at' | 'title'>;
      songs: Table<Song, 'wedding_id'>;
      activity_log: Table<ActivityLog, 'wedding_id' | 'table_name' | 'action'>;
      exchange_rates: Table<ExchangeRate, 'date' | 'source' | 'buy' | 'sell'>;
      rsvp_responses: Table<RsvpResponse, 'wedding_id' | 'household_id' | 'answers'>;
    };
    Views: {
      vendor_balances: View<VendorBalance>;
      category_status: View<CategoryStatus>;
      guest_side_totals: View<GuestSideTotals>;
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
          p_answers: { id: string; attending: boolean; menu: Menu; dietary_notes?: string | null }[];
          p_version: string;
        };
        /** La versión nueva. */
        Returns: string;
      };
      is_member: { Args: { p_wedding: string }; Returns: boolean };
      my_calendar_token: { Args: { p_wedding: string }; Returns: string };
      regenerate_calendar_token: { Args: { p_wedding: string }; Returns: string };
      add_households: {
        Args: { p_wedding: string; p_side: Side; p_group: string | null; p_items: { name: string; people: string[] }[] };
        Returns: number;
      };
      save_household: {
        Args: {
          p_id: string;
          p_version: string;
          p_name: string;
          p_side: Side;
          p_group: string | null;
          p_people: { id?: string; name: string; is_child: boolean; updated_at?: string }[];
          p_removed: string[];
        };
        Returns: string;
      };
      set_vendor_items: { Args: { p_vendor: string; p_items: { label: string; included: boolean }[] }; Returns: null };
      wedding_usd_rate: { Args: { p_wedding: string; p_on?: string | null }; Returns: number | null };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
