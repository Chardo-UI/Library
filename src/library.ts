// ── Type Definitions ───────────────────────────────────────────

export type ItemCategory = "book" | "magazine" | "digital";

export type MemberStats = {
  memberId: string;
  name: string;
  totalBorrowed: number;   // termasuk yang sudah dikembalikan
  activeLoans: number;     // yang masih dipinjam saat ini
  totalFine: number;       // total denda dari pinjaman aktif yang overdue
};

export type CatalogSummary = {
  total: number;
  byCategory: Map<ItemCategory, number>;
};

export type LoanRecord = {
  loanId: string;
  memberId: string;
  itemId: string;
  borrowDate: Date;
  returnDate?: Date;       // undefined = masih dipinjam
  fine?: number;
};

export type BorrowStats = {
  itemId: string;
  title: string;
  borrowCount: number;
};

// ── Abstract Base: LibraryItem ────────────────────────────────

export abstract class LibraryItem {
  constructor(
    public readonly itemId: string,
    public readonly title: string,
    public readonly year: number
  ) {}

  abstract getCategory(): ItemCategory;
  abstract getDescription(): string;
  abstract isAvailable(): boolean;
  abstract checkout(): void;
  abstract checkin(): void;
}

// ── Book ──────────────────────────────────────────────────────

export class Book extends LibraryItem {
  public availableCopies: number;

  constructor(
    itemId: string,
    title: string,
    year: number,
    public readonly author: string,
    public readonly totalCopies: number
  ) {
    super(itemId, title, year);
    this.availableCopies = totalCopies;
  }

  getCategory(): ItemCategory {
    return "book";
  }

  getDescription(): string {
    return `Buku: "${this.title}" oleh ${this.author} (${this.year}) — ${this.availableCopies}/${this.totalCopies} tersedia`;
  }

  isAvailable(): boolean {
    return this.availableCopies > 0;
  }

  checkout(): void {
    if (this.availableCopies <= 0) {
      throw new Error(`Item ${this.itemId} tidak tersedia / stok habis`);
    }
    this.availableCopies--;
  }

  checkin(): void {
    this.availableCopies++;
  }
}

// ── Magazine ──────────────────────────────────────────────────

export class Magazine extends LibraryItem {
  private _available = true;

  constructor(
    itemId: string,
    title: string,
    year: number,
    public readonly edition: string,
    public readonly publisher: string
  ) {
    super(itemId, title, year);
  }

  getCategory(): ItemCategory {
    return "magazine";
  }

  getDescription(): string {
    const status = this._available ? "tersedia" : "sedang dipinjam";
    return `Majalah: "${this.title}" edisi ${this.edition} oleh ${this.publisher} (${this.year}) — ${status}`;
  }

  isAvailable(): boolean {
    return this._available;
  }

  checkout(): void {
    if (!this._available) {
      throw new Error(`Item ${this.itemId} tidak tersedia / stok habis`);
    }
    this._available = false;
  }

  checkin(): void {
    this._available = true;
  }
}

// ── DigitalBook ───────────────────────────────────────────────

export class DigitalBook extends LibraryItem {
  constructor(
    itemId: string,
    title: string,
    year: number,
    public readonly author: string,
    public readonly url: string
  ) {
    super(itemId, title, year);
  }

  getCategory(): ItemCategory {
    return "digital";
  }

  getDescription(): string {
    return `Buku Digital: "${this.title}" oleh ${this.author} (${this.year}) — ${this.url}`;
  }

  isAvailable(): boolean {
    return false;
  }

  checkout(): void {
    throw new Error(
      `Item ${this.itemId} tidak dapat dipinjam karena merupakan buku digital`
    );
  }

  checkin(): void {
    // no-op: digital items don't have physical stock
  }
}

// ── Member ────────────────────────────────────────────────────

export class Member {
  constructor(
    public readonly memberId: string,
    public readonly name: string,
    public readonly email: string
  ) {}
}

// ── Library ───────────────────────────────────────────────────

export class Library {
  private items = new Map<string, LibraryItem>();
  private members = new Map<string, Member>();
  private loans: LoanRecord[] = [];
  private loanCounter = 0;

  constructor(public readonly name: string) {}

  // ── Collection Management ──────────────────────────────────

  addItem(item: LibraryItem): void {
    if (this.items.has(item.itemId)) {
      throw new Error(`Item dengan ID ${item.itemId} sudah ada di katalog`);
    }
    this.items.set(item.itemId, item);
  }

  registerMember(member: Member): void {
    if (this.members.has(member.memberId)) {
      throw new Error(`Anggota dengan ID ${member.memberId} sudah terdaftar`);
    }
    this.members.set(member.memberId, member);
  }

  findItem(itemId: string): LibraryItem | undefined {
    return this.items.get(itemId);
  }

  findMember(memberId: string): Member | undefined {
    return this.members.get(memberId);
  }

  getCatalogSummary(): CatalogSummary {
    const byCategory = new Map<ItemCategory, number>();
    for (const item of this.items.values()) {
      const cat = item.getCategory();
      byCategory.set(cat, (byCategory.get(cat) ?? 0) + 1);
    }
    return { total: this.items.size, byCategory };
  }

  // ── Borrowing ──────────────────────────────────────────────

  borrowItem(
    memberId: string,
    itemId: string,
    borrowDate: Date = new Date()
  ): LoanRecord {
    const member = this.members.get(memberId);
    if (!member) {
      throw new Error(`Anggota dengan ID ${memberId} tidak ditemukan`);
    }

    const item = this.items.get(itemId);
    if (!item) {
      throw new Error(`Item dengan ID ${itemId} tidak ditemukan`);
    }

    if (item instanceof DigitalBook) {
      throw new Error(
        `Item ${itemId} tidak dapat dipinjam karena merupakan buku digital`
      );
    }

    const activeCount = this.loans.filter(
      (l) => l.memberId === memberId && l.returnDate === undefined
    ).length;
    if (activeCount >= 3) {
      throw new Error(
        `Anggota ${memberId} telah mencapai batas pinjam maksimum (3 item)`
      );
    }

    // Will throw if stock is empty
    item.checkout();

    this.loanCounter++;
    const loanId = `LN-${String(this.loanCounter).padStart(4, "0")}`;
    const record: LoanRecord = { loanId, memberId, itemId, borrowDate };
    this.loans.push(record);
    return record;
  }

  // ── Returning ──────────────────────────────────────────────

  returnItem(
    memberId: string,
    itemId: string,
    dueDays = 7,
    ratePerDay = 1000
  ): LoanRecord {
    const loan = this.loans
      .filter(
        (l) =>
          l.memberId === memberId &&
          l.itemId === itemId &&
          l.returnDate === undefined
      )
      .at(-1);

    if (!loan) {
      throw new Error(
        `Anggota ${memberId} tidak memiliki pinjaman aktif untuk item ${itemId}`
      );
    }

    const returnDate = new Date();
    const daysHeld = Math.floor(
      (returnDate.getTime() - loan.borrowDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const daysLate = Math.max(0, daysHeld - dueDays);

    loan.returnDate = returnDate;
    loan.fine = daysLate * ratePerDay;

    this.items.get(itemId)?.checkin();

    return loan;
  }

  // ── Search ─────────────────────────────────────────────────

  searchItems(keyword: string, category?: ItemCategory): LibraryItem[] {
    const kw = keyword.toLowerCase();
    return Array.from(this.items.values()).filter((item) => {
      const matchesKeyword = kw === "" || item.title.toLowerCase().includes(kw);
      const matchesCategory = category === undefined || item.getCategory() === category;
      return matchesKeyword && matchesCategory;
    });
  }

  // ── Reports ────────────────────────────────────────────────

  getActiveLoans(): LoanRecord[] {
    return this.loans.filter((l) => l.returnDate === undefined);
  }

  getOverdueLoans(dueDays = 7): LoanRecord[] {
    const now = new Date();
    return this.getActiveLoans().filter((loan) => {
      const daysHeld = Math.floor(
        (now.getTime() - loan.borrowDate.getTime()) / (1000 * 60 * 60 * 24)
      );
      return daysHeld > dueDays;
    });
  }

  getMostBorrowedItems(n: number): BorrowStats[] {
    const counts = new Map<string, number>();
    for (const loan of this.loans) {
      const item = this.items.get(loan.itemId);
      if (!item || item instanceof DigitalBook) continue;
      counts.set(loan.itemId, (counts.get(loan.itemId) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([itemId, borrowCount]) => ({
        itemId,
        title: this.items.get(itemId)!.title,
        borrowCount,
      }))
      .sort((a, b) => b.borrowCount - a.borrowCount)
      .slice(0, n);
  }

  getMemberStats(
    memberId: string,
    dueDays = 7,
    ratePerDay = 1000
  ): MemberStats {
    const member = this.members.get(memberId);
    if (!member) {
      throw new Error(`Anggota dengan ID ${memberId} tidak ditemukan`);
    }

    const memberLoans = this.loans.filter((l) => l.memberId === memberId);
    const activeLoans = memberLoans.filter((l) => l.returnDate === undefined);

    const now = new Date();
    let totalFine = 0;
    for (const loan of activeLoans) {
      const daysHeld = Math.floor(
        (now.getTime() - loan.borrowDate.getTime()) / (1000 * 60 * 60 * 24)
      );
      totalFine += Math.max(0, daysHeld - dueDays) * ratePerDay;
    }

    return {
      memberId,
      name: member.name,
      totalBorrowed: memberLoans.length,
      activeLoans: activeLoans.length,
      totalFine,
    };
  }

  getTotalFines(dueDays = 7, ratePerDay = 1000): number {
    const now = new Date();
    let total = 0;
    for (const loan of this.getActiveLoans()) {
      const daysHeld = Math.floor(
        (now.getTime() - loan.borrowDate.getTime()) / (1000 * 60 * 60 * 24)
      );
      total += Math.max(0, daysHeld - dueDays) * ratePerDay;
    }
    return total;
  }
}