package in.bookwithq.api;

import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

@RestController
@RequestMapping("/api")
class Appointments {
    record ServiceInput(@NotNull UUID businessId, @NotBlank @Size(max=120) String name,
        @NotNull @Min(0) @Max(1000000000) Long pricePaise, @NotNull @Min(1) @Max(1440) Integer durationMinutes,
        @NotBlank @Size(max=500) String paymentTerms, @NotNull @Size(max=2000) String instructions,
        @Min(0) @Max(120) Integer graceMinutes) {}
    record LatePolicy(@NotNull @Min(0) @Max(120) Integer graceMinutes) {}
    record SlotInput(@NotNull @Future OffsetDateTime startsAt) {}
    record BookingInput(@NotNull UUID slotId, @Min(0) @Max(120) Integer graceMinutes) {}
    record Created(UUID id) {}
    private final JdbcClient db;
    Appointments(JdbcClient db) { this.db=db; }

    @PostMapping("/services") @ResponseStatus(CREATED)
    Created publish(Principal owner, @Valid @RequestBody ServiceInput s) {
        return new Created(db.sql("""
            INSERT INTO services(owner_id,business_id,business_name,name,price_paise,duration_minutes,payment_terms,instructions,grace_minutes)
            SELECT b.owner_id,b.id,b.name,?,?,?,?,?,? FROM businesses b
            JOIN accounts a ON a.id=b.owner_id WHERE b.id=? AND a.email=? RETURNING services.id
            """).params(s.name().trim(),s.pricePaise(),s.durationMinutes(),s.paymentTerms().trim(),s.instructions().trim(),
                s.graceMinutes() == null ? 10 : s.graceMinutes(),s.businessId(),owner.getName()).query(UUID.class).optional()
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND)));
    }

    @GetMapping("/business/services")
    List<Map<String,Object>> ownedServices(Principal owner) {
        return db.sql(CATALOG + " JOIN accounts a ON a.id=b.owner_id WHERE a.email=? ORDER BY b.name,s.name,s.id")
            .param(owner.getName()).query().listOfRows();
    }

    @PostMapping("/business/services/{id}/late-policy")
    @ResponseStatus(NO_CONTENT)
    void setLatePolicy(Principal owner, @PathVariable UUID id, @Valid @RequestBody LatePolicy input) {
        int updated = db.sql("""
            UPDATE services s SET grace_minutes=? FROM accounts a
            WHERE s.id=? AND a.id=s.owner_id AND a.email=?
            """).params(input.graceMinutes(),id,owner.getName()).update();
        if (updated == 0) throw new ResponseStatusException(NOT_FOUND);
    }

    private static final String CATALOG = """
        SELECT s.id,s.name,s.price_paise,s.duration_minutes,s.payment_terms,s.instructions,s.grace_minutes,
               b.id AS business_id,b.name AS business_name,b.category,b.address,b.city,b.description,b.phone,b.latitude,b.longitude
        FROM services s JOIN businesses b ON b.id=s.business_id
        """;

    @GetMapping("/services")
    List<Map<String,Object>> services() {
        return db.sql(CATALOG + " ORDER BY b.name,s.name,s.id").query().listOfRows();
    }

    @PostMapping("/services/{serviceId}/slots") @ResponseStatus(CREATED) @Transactional
    Created addSlot(Principal owner,@PathVariable UUID serviceId,@Valid @RequestBody SlotInput input) {
        // Serialize edits to this service so concurrent requests cannot publish overlapping slots.
        int duration=db.sql("""
            SELECT s.duration_minutes FROM services s JOIN accounts a ON s.owner_id=a.id
            WHERE s.id=? AND a.email=? FOR UPDATE OF s
            """).params(serviceId,owner.getName()).query(Integer.class).optional()
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
        return db.sql("""
            INSERT INTO slots(service_id,starts_at) SELECT ?,?::timestamptz
            WHERE ?::timestamptz > now() AND NOT EXISTS (
              SELECT 1 FROM slots WHERE service_id=? AND starts_at < ?::timestamptz
              AND starts_at + make_interval(mins => ?) > ?::timestamptz)
            RETURNING id
            """).params(serviceId,input.startsAt(),input.startsAt(),serviceId,input.startsAt().plusMinutes(duration),
                duration,input.startsAt()).query(UUID.class).optional().map(Created::new)
            .orElseThrow(() -> new ResponseStatusException(CONFLICT,"Time is unavailable"));
    }

    @GetMapping("/services/{serviceId}/slots")
    List<Map<String,Object>> slots(@PathVariable UUID serviceId) {
        return db.sql("""
            SELECT s.id,s.starts_at FROM slots s WHERE s.service_id=? AND s.starts_at>now()
            AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id=s.id AND b.state <> 'cancelled') ORDER BY starts_at
            """).param(serviceId).query().listOfRows();
    }

    @PostMapping("/bookings") @ResponseStatus(CREATED)
    Created book(Principal customer,@Valid @RequestBody BookingInput input) {
        return db.sql("""
            INSERT INTO bookings(slot_id,customer_id,grace_minutes)
            SELECT t.id,a.id,s.grace_minutes FROM slots t JOIN services s ON s.id=t.service_id
            CROSS JOIN accounts a WHERE t.id=? AND t.starts_at>now() AND a.email=?
              AND s.grace_minutes=coalesce(?,s.grace_minutes)
            ON CONFLICT(slot_id) WHERE state <> 'cancelled' DO NOTHING RETURNING id
            """).param(input.slotId()).param(customer.getName()).param(new org.springframework.jdbc.core.SqlParameterValue(java.sql.Types.INTEGER, input.graceMinutes())).query(UUID.class).optional().map(Created::new)
            .orElseThrow(() -> new ResponseStatusException(CONFLICT,"Slot is unavailable"));
    }

    @PostMapping("/bookings/{id}/cancel")
    @ResponseStatus(NO_CONTENT)
    void cancel(Principal customer, @PathVariable UUID id) {
        int updated = db.sql("""
            UPDATE bookings b SET state='cancelled' FROM accounts a, slots t
            WHERE b.id=? AND b.customer_id=a.id AND a.email=? AND b.slot_id=t.id
              AND b.state='confirmed' AND t.starts_at > clock_timestamp()
            """).params(id, customer.getName()).update();
        requireChange(updated, "This appointment can no longer be cancelled.");
    }

    @PostMapping("/business/bookings/{id}/{action}")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void advance(Principal owner, @PathVariable UUID id, @PathVariable String action) {
        String from, to;
        switch (action) {
            case "no-show" -> { from = "confirmed"; to = "no_show"; }
            case "check-in" -> { from = "confirmed"; to = "waiting"; }
            case "start" -> { from = "called"; to = "in_service"; }
            case "complete" -> { from = "in_service"; to = "completed"; }
            default -> throw new ResponseStatusException(NOT_FOUND);
        }
        UUID serviceId = db.sql("""
            SELECT s.id FROM services s JOIN accounts a ON a.id=s.owner_id
            JOIN slots t ON t.service_id=s.id JOIN bookings b ON b.slot_id=t.id
            WHERE b.id=? AND a.email=? FOR UPDATE OF s
            """).params(id, owner.getName()).query(UUID.class).optional()
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));

        int updated = db.sql("""
            UPDATE bookings b SET state=?, checked_in_at=
                CASE WHEN ?='waiting' THEN clock_timestamp() ELSE b.checked_in_at END
            FROM slots t WHERE b.id=? AND b.slot_id=t.id AND t.service_id=? AND b.state=?
              AND (? <> 'no_show' OR clock_timestamp() >= t.starts_at + make_interval(mins => b.grace_minutes))
            """).params(to, to, id, serviceId, from, to).update();
        requireChange(updated, action.equals("no-show")
            ? "No-show is available after the grace period and only before check-in."
            : "This appointment has changed. Refresh and try again.");
    }

    @PostMapping("/business/services/{id}/call-next")
    @Transactional
    Created callNext(Principal owner, @PathVariable UUID id) {
        db.sql("""
            SELECT s.id FROM services s JOIN accounts a ON a.id=s.owner_id
            WHERE s.id=? AND a.email=? FOR UPDATE OF s
            """).params(id, owner.getName()).query(UUID.class).optional()
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
        return db.sql("""
            UPDATE bookings SET state='called' WHERE id=(
                SELECT b.id FROM bookings b JOIN slots t ON t.id=b.slot_id
                WHERE t.service_id=? AND b.state='waiting'
                AND NOT EXISTS (
                    SELECT 1 FROM bookings active JOIN slots ta ON ta.id=active.slot_id
                    WHERE ta.service_id=t.service_id AND active.state IN ('called','in_service')
                )
                ORDER BY b.checked_in_at, b.created_at, b.id LIMIT 1
            ) RETURNING id
            """).param(id).query(UUID.class).optional().map(Created::new)
            .orElseThrow(() -> new ResponseStatusException(CONFLICT,
                "No one is waiting, or this service already has an active appointment."));
    }

    private static void requireChange(int updated, String message) {
        if (updated == 0) throw new ResponseStatusException(CONFLICT, message);
    }

    private static final String BOOKING_DETAILS = """
        SELECT b.id,b.state,b.checked_in_at,t.service_id,b.created_at,t.starts_at,p.name AS business_name,s.name,s.price_paise,s.duration_minutes,
        b.grace_minutes,t.starts_at + make_interval(mins => b.grace_minutes) AS grace_deadline,
        b.state='confirmed' AND clock_timestamp() >= t.starts_at + make_interval(mins => b.grace_minutes) AS can_mark_no_show,
        s.payment_terms,s.instructions FROM bookings b JOIN slots t ON t.id=b.slot_id
        JOIN services s ON s.id=t.service_id JOIN businesses p ON p.id=s.business_id
        """;

    @GetMapping("/bookings/mine")
    List<Map<String,Object>> mine(Principal customer) {
        return db.sql(BOOKING_DETAILS+" JOIN accounts a ON a.id=b.customer_id WHERE a.email=? ORDER BY t.starts_at")
            .param(customer.getName()).query().listOfRows();
    }

    @GetMapping("/business/bookings")
    List<Map<String,Object>> schedule(Principal owner) {
        return db.sql(BOOKING_DETAILS.replace("SELECT b.id,", "SELECT customer.email AS customer_email,b.id,")+
            " JOIN accounts customer ON customer.id=b.customer_id JOIN accounts owner ON owner.id=s.owner_id WHERE owner.email=? ORDER BY t.starts_at")
            .param(owner.getName()).query().listOfRows();
    }
}
