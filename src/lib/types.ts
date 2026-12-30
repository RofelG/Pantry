/** Grocy stores booleans as 0/1. */
export type Bit = 0 | 1
export interface Named { id: number; name: string; description?: string | null; active?: Bit }
export interface Unit extends Named { name_plural: string | null }
export interface Location extends Named { is_freezer: Bit }
export interface Product extends Named {
  product_group_id: number | null; location_id: number; shopping_location_id: number | null
  qu_id_purchase: number; qu_id_stock: number; qu_id_consume: number; qu_id_price: number
  min_stock_amount: number; default_best_before_days: number; default_best_before_days_after_freezing: number
  picture_file_name: string | null; enable_tare_weight_handling: Bit; tare_weight: number
  parent_product_id: number | null; due_type: 1 | 2; quick_consume_amount: number; quick_open_amount: number
  no_own_stock: Bit; disable_open: Bit; calories: number | null; default_consume_location_id: number | null
  hide_on_stock_overview: Bit
}
export interface StockRow {
  product_id: number; amount: number; amount_aggregated: number; amount_opened: number; value: number
  best_before_date: string | null; due_type: 1 | 2; product: Product
}
/** Grocy's stock_current_locations view. Its id is a dummy, so it is not a real key. */
export interface StockLocation { id: number; product_id: number; location_id: number; location_name: string }
export interface Volatile {
  due_products: StockRow[]; overdue_products: StockRow[]; expired_products: StockRow[]
  missing_products: { id: number; name: string; amount_missing: number; is_partly_in_stock: Bit; product: Product }[]
}
export interface Barcode { id: number; product_id: number; barcode: string; qu_id: number | null; amount: number | null; shopping_location_id: number | null; note: string | null }
export interface ProductDetails {
  product: Product; product_barcodes: Barcode[]; last_purchased: string | null; last_used: string | null
  stock_amount: number; stock_value: number; stock_amount_opened: number; stock_amount_aggregated: number
  last_price: number | null; avg_price: number | null; last_shopping_location_id: number | null
  next_due_date: string | null; average_shelf_life_days: number; spoil_rate_percent: number
}
export interface Entry {
  id: number; product_id: number; amount: number; best_before_date: string; purchased_date: string | null; stock_id: string
  price: number | null; open: Bit; opened_date: string | null; location_id: number; shopping_location_id: number | null; note: string | null
}
export interface Conversion { product_id: number; from_qu_id: number; to_qu_id: number; factor: number }
export interface LogRow {
  id: number; product_id: number; amount: number; transaction_type: string; transaction_id: string; undone: Bit; spoiled: Bit
  price: number | null; purchased_date: string | null; row_created_timestamp: string; location_id: number | null; user_id: number; best_before_date: string | null
}
export interface ShoppingItem { id: number; product_id: number | null; note: string | null; amount: number; shopping_list_id: number; done: Bit; qu_id: number | null }
export interface Recipe extends Named { picture_file_name: string | null; base_servings: number; desired_servings: number; type: string; product_id: number | null; not_check_shoppinglist: Bit }
export interface RecipePos { id: number; recipe_id: number; product_id: number; amount: number; qu_id: number; note: string | null; ingredient_group: string | null; variable_amount: string | null; not_check_stock_fulfillment: Bit; only_check_single_unit_in_stock: Bit }
export interface RecipePosResolved { recipe_id: number; recipe_pos_id: number; product_id: number; recipe_amount: number; stock_amount: number; need_fulfilled: Bit; missing_amount: number; qu_id: number; is_nested_recipe_pos: Bit; ingredient_group: string | null; note: string | null; recipe_variable_amount: string | null; product_name: string }
export interface Fulfillment { recipe_id: number; need_fulfilled: Bit; need_fulfilled_with_shopping_list: Bit; missing_products_count: number; costs: number; costs_per_serving: number; calories: number; due_score: number }
export interface User { id: number; username: string; display_name: string }
export interface ChoreRow { chore_id: number; chore_name: string; last_tracked_time: string | null; next_estimated_execution_time: string | null; next_execution_assigned_user: User | null; track_date_only: Bit }
export interface Task extends Named { due_date: string | null; done: Bit; done_timestamp: string | null; category_id: number | null; assigned_to_user_id: number | null }
export interface BatteryRow { battery_id: number; last_tracked_time: string | null; next_estimated_charge_time: string | null; battery: Named & { used_in: string | null; charge_interval_days: number } }
export interface Meal { id: number; day: string; type: 'recipe' | 'product' | 'note'; recipe_id: number | null; recipe_servings: number; note: string | null; product_id: number | null; product_amount: number; product_qu_id: number | null; done: Bit; section_id: number }
export interface Section extends Named { sort_number: number | null; time_info: string | null }
export interface Equipment extends Named { instruction_manual_file_name: string | null }
export interface AppConfig { grocy: Record<string, string | boolean>; grocyUrl: string; pushKey: string }
