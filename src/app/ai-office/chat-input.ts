export function containsCardNumber(text: string) {
  return [...text.normalize("NFKC").matchAll(/(?<!\d)(?:\d[ \t-]?){12,18}\d(?!\d)/g)].some(([match]) => {
    const digits = match.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19) return false;
    const checksum = [...digits].reverse().reduce((total, digit, index) => {
      const number = Number(digit) * (index % 2 ? 2 : 1);
      return total + (number > 9 ? number - 9 : number);
    }, 0);
    return checksum % 10 === 0;
  });
}
