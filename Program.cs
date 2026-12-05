using Npgsql;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(
    builder.Configuration.GetConnectionString("Database")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__Database.")));
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();
var db = app.Services.GetRequiredService<NpgsqlDataSource>();
if (args.Contains("--migrate"))
{
    await using var migration = db.CreateCommand(await File.ReadAllTextAsync("schema.sql"));
    await migration.ExecuteNonQueryAsync();
    return;
}

app.MapGet("/health", async (CancellationToken ct) =>
{
    await using var cmd = db.CreateCommand("SELECT 1 FROM entries LIMIT 1");
    await cmd.ExecuteScalarAsync(ct);
    return Results.Ok();
});

app.MapGet("/api/entries", async (DateOnly from, DateOnly to, long? before, CancellationToken ct) =>
{
    if (from > to || to.DayNumber - from.DayNumber > 366 || before is <= 0)
        return Results.BadRequest(new { error = "Selecione um intervalo de até 367 dias." });

    await using var connection = await db.OpenConnectionAsync(ct);
    await using var transaction = await connection.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
    await using var summary = new NpgsqlCommand("""
        SELECT coalesce(sum(cents::numeric) FILTER (WHERE cents > 0), 0),
               coalesce(-sum(cents::numeric) FILTER (WHERE cents < 0), 0)
        FROM entries WHERE day BETWEEN @from AND @to
        """, connection, transaction);
    summary.Parameters.AddWithValue("from", from);
    summary.Parameters.AddWithValue("to", to);
    decimal income, expense;
    await using (var totals = await summary.ExecuteReaderAsync(ct))
    {
        await totals.ReadAsync(ct);
        income = totals.GetDecimal(0);
        expense = totals.GetDecimal(1);
    }
    await using var page = new NpgsqlCommand("""
        SELECT id, day, memo, cents, reversal_of, EXISTS (SELECT 1 FROM entries r WHERE r.reversal_of = e.id)
        FROM entries e WHERE day BETWEEN @from AND @to AND id < @before
        ORDER BY id DESC LIMIT 26
        """, connection, transaction);
    page.Parameters.AddWithValue("from", from);
    page.Parameters.AddWithValue("to", to);
    page.Parameters.AddWithValue("before", before ?? long.MaxValue);
    var items = new List<Entry>();
    await using (var rows = await page.ExecuteReaderAsync(ct))
        while (await rows.ReadAsync(ct))
            items.Add(new(rows.GetInt64(0), rows.GetFieldValue<DateOnly>(1), rows.GetString(2),
                rows.GetInt32(3), rows.IsDBNull(4) ? null : rows.GetInt64(4), rows.GetBoolean(5)));
    var next = items.Count > 25 ? items[24].Id : (long?)null;
    return Results.Ok(new { income, expense, balance = income - expense, items = items.Take(25), next });
});

app.MapPost("/api/entries", async (NewEntry input, CancellationToken ct) =>
{
    var memo = input.Memo?.Trim();
    if (input.Key == Guid.Empty || memo is null || memo.Length is < 1 or > 120 ||
        input.Cents is 0 or < -100_000_000 or > 100_000_000 || input.Day.Year is < 2000 or > 2100)
        return Results.BadRequest(new { error = "Informe descrição, data e valor válidos." });
    await using var cmd = db.CreateCommand("""
        INSERT INTO entries (request_key, day, memo, cents) VALUES (@key, @day, @memo, @cents)
        ON CONFLICT (request_key) DO UPDATE SET request_key = excluded.request_key
        WHERE entries.day = excluded.day AND entries.memo = excluded.memo
          AND entries.cents = excluded.cents AND entries.reversal_of IS NULL
        RETURNING id
        """);
    cmd.Parameters.AddWithValue("key", input.Key);
    cmd.Parameters.AddWithValue("day", input.Day);
    cmd.Parameters.AddWithValue("memo", memo);
    cmd.Parameters.AddWithValue("cents", input.Cents);
    return await cmd.ExecuteScalarAsync(ct) is long id
        ? Results.Ok(new { id })
        : Results.Conflict(new { error = "Esta chave já foi usada com outros dados." });
});

app.MapPost("/api/entries/{id:long}/reverse", async (long id, CancellationToken ct) =>
{
    await using var cmd = db.CreateCommand("""
        INSERT INTO entries (day, memo, cents, reversal_of)
        SELECT day, memo, -cents, id FROM entries WHERE id = @id AND reversal_of IS NULL
        ON CONFLICT (reversal_of) DO UPDATE SET reversal_of = excluded.reversal_of
        RETURNING id
        """);
    cmd.Parameters.AddWithValue("id", id);
    return await cmd.ExecuteScalarAsync(ct) is long reversalId
        ? Results.Ok(new { id = reversalId })
        : Results.NotFound(new { error = "Lançamento original não encontrado." });
});

app.Run();

record NewEntry(Guid Key, DateOnly Day, string? Memo, int Cents);
record Entry(long Id, DateOnly Day, string Memo, int Cents, long? ReversalOf, bool Reversed);
