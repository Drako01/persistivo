export type Ticket = Readonly<{ generation: number }>;
/** Session-local monotonic capability; stale async completions cannot update a replacement panel. */
export class Session {
  private generation = 0;
  private active: Ticket | undefined;
  private root: string | undefined;
  begin(): Ticket | undefined {
    if (this.active) return;
    const ticket = Object.freeze({ generation: ++this.generation });
    this.active = ticket;
    return ticket;
  }
  isCurrent(ticket: Ticket): boolean {
    return this.active === ticket && ticket.generation === this.generation;
  }
  bind(ticket: Ticket, root: string): boolean {
    if (!this.isCurrent(ticket) || !root) return false;
    this.root = root;
    return true;
  }
  project(): string | undefined {
    return this.root;
  }
  finish(ticket: Ticket): boolean {
    if (this.active !== ticket) return false;
    const current = this.isCurrent(ticket);
    this.active = undefined;
    return current;
  }
  invalidate(): void {
    this.generation++;
    this.active = undefined;
    this.root = undefined;
  }
}
