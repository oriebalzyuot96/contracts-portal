export enum VariableType {
  Text = 'text',
  Date = 'date',
  Amount = 'amount',
  Number = 'number',
  NationalId = 'nationalId',
  Iban = 'iban',
  Phone = 'phone',
  Email = 'email',
  List = 'list',
}

export enum DateCalendarKind {
  Gregorian = 'gregorian',
  Hijri = 'hijri',
}

export enum AmountFormat {
  Plain = 'plain',
  Grouped = 'grouped',
  WordsAr = 'wordsAr',
  WordsEn = 'wordsEn',
}

export enum VariableError {
  Required = 'required',
  Amount = 'amount',
  Number = 'number',
  NationalId = 'nationalId',
  Iban = 'iban',
  Phone = 'phone',
  Email = 'email',
  Date = 'date',
  List = 'list',
}
