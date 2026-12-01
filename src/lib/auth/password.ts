export function validatePassword(password: string, confirmPassword: string) {
  if (password.length < 8) return "密碼至少需要 8 個字元。";
  if (password.trim().length !== password.length || !password.trim()) return "密碼不可空白或包含前後空格。";
  // 跟 Supabase 專案的密碼規則設定一致（至少 8 字元、同時包含英文字母與
  // 數字），前端先擋掉明顯不符合規則的輸入，避免使用者送出後才在
  // signUp()/updateUser() 收到 Supabase 那邊的通用錯誤訊息。
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "密碼需同時包含英文字母與數字。";
  if (password !== confirmPassword) return "兩次輸入的密碼不一致。";
  return "";
}
