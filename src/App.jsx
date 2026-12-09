import Admin from "./admin/admin";
import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./App.css";

const getEffectivePrice = (product) => {
  const price = Number(product.price) || 0;
  const discountPrice =
    product.discount_price == null ? null : Number(product.discount_price);

  return Number.isFinite(discountPrice) &&
    discountPrice >= 0 &&
    discountPrice < price
    ? discountPrice
    : price;
};

const isProductAvailable = (product) =>
  product.is_available !== false;

const whatsappBusinessNumber = (
  import.meta.env.VITE_WHATSAPP_BUSINESS_NUMBER || ""
).replace(/\D/g, "");

function App() {
  if (window.location.pathname === "/admin") {
    return <Admin />;
  }

  return <Storefront />;
}

function Storefront() {
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [cart, setCart] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [submittedOrder, setSubmittedOrder] = useState(null);
  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    address: "",
    instructions: "",
  });

  useEffect(() => {
    let active = true;

    const loadProducts = async () => {
      try {
        const { data, error } = await supabase
          .from("products")
          .select("*")
          .order("id", { ascending: true });

        if (!active) return;

        if (error) {
          setProductsError(error.message);
        } else {
          setProducts(data ?? []);
          setProductsError("");
        }
      } catch (error) {
        if (!active) return;

        setProductsError(
          error instanceof Error ? error.message : "Unable to load products."
        );
      } finally {
        if (active) setProductsLoading(false);
      }
    };

    loadProducts();

    return () => {
      active = false;
    };
  }, []);

  const categories = [
    "All",
    ...new Set(products.map((product) => product.category).filter(Boolean)),
  ];
  const filteredProducts =
    selectedCategory === "All"
      ? products
      : products.filter((product) => product.category === selectedCategory);

  const addToCart = (product) => {
    setSubmittedOrder(null);
    setCheckoutError("");
    setCart((previous) => {
      const existing = previous.find((item) => item.id === product.id);
      const price = getEffectivePrice(product);

      if (existing) {
        return previous.map((item) =>
          item.id === product.id
            ? { ...item, price, quantity: item.quantity + 1 }
            : item
        );
      }

      return [...previous, { ...product, price, quantity: 1 }];
    });
  };

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);

  const cartTotal = cart.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );

  const changeQuantity = (productId, amount) => {
    setCart((previous) =>
      previous
        .map((item) =>
          item.id === productId
            ? { ...item, quantity: item.quantity + amount }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
    setCheckoutError("");
  };

  const openCheckout = () => {
    setCheckoutError("");
    setCheckoutOpen(true);
  };

  const placeOrderOnWhatsApp = async (event) => {
    event.preventDefault();
    setCheckoutError("");

    if (cart.length === 0) {
      setCheckoutError("Add at least one sweet to your cart before checkout.");
      return;
    }

    const name = customer.name.trim();
    const phone = customer.phone.replace(/\D/g, "");
    const address = customer.address.trim();

    if (name.length < 2) {
      setCheckoutError("Enter your full name.");
      return;
    }

    if (phone.length < 7 || phone.length > 15) {
      setCheckoutError("Enter a valid mobile number with country code.");
      return;
    }

    if (address.length < 10) {
      setCheckoutError("Enter a complete delivery address.");
      return;
    }

    if (!/^\d{7,15}$/.test(whatsappBusinessNumber)) {
      setCheckoutError(
        "WhatsApp ordering is not configured. Set VITE_WHATSAPP_BUSINESS_NUMBER in your .env file."
      );
      return;
    }

    if (!globalThis.crypto?.randomUUID) {
      setCheckoutError("This browser cannot generate a secure order ID.");
      return;
    }

    const orderId = globalThis.crypto.randomUUID();
    const orderNumber = `SS-${orderId.toUpperCase()}`;
    const items = cart.map((item) => ({
      product_id: String(item.id),
      name: item.name,
      quantity: item.quantity,
      unit_price: Number(item.price),
      line_total: Number((item.price * item.quantity).toFixed(2)),
    }));
    const totalAmount = Number(
      items.reduce((total, item) => total + item.line_total, 0).toFixed(2)
    );
    const instructions = customer.instructions.trim();
    const message = [
      "*SRAVANI SWEETS ORDER*",
      `Order ID: ${orderNumber}`,
      `Customer: ${name}`,
      `Mobile: ${phone}`,
      `Delivery address: ${address}`,
      "",
      "*Items:*",
      ...items.map(
        (item) =>
          `• ${item.name} — ${item.quantity} kg × ₹${item.unit_price.toLocaleString("en-IN")}/kg = ₹${item.line_total.toLocaleString("en-IN")}`
      ),
      "",
      `Total: ₹${totalAmount.toLocaleString("en-IN")}`,
      `Special instructions: ${instructions || "None"}`,
      "",
      "Order status: Pending (awaiting shop confirmation)",
    ].join("\n");
    const whatsappUrl = `https://wa.me/${whatsappBusinessNumber}?text=${encodeURIComponent(message)}`;
    const whatsappWindow = window.open("about:blank", "_blank");

    if (whatsappWindow) {
      whatsappWindow.opener = null;
    }

    setSubmittingOrder(true);

    try {
      const { error } = await supabase.from("orders").insert({
        id: orderId,
        order_number: orderNumber,
        customer_name: name,
        customer_phone: phone,
        delivery_address: address,
        special_instructions: instructions || null,
        items,
        total_amount: totalAmount,
        status: "Pending",
      });

      if (error) throw error;

      if (whatsappWindow) {
        whatsappWindow.location.href = whatsappUrl;
      }

      setSubmittedOrder({ orderNumber, whatsappUrl });
      setCart([]);
    } catch (error) {
      if (whatsappWindow && !whatsappWindow.closed) {
        whatsappWindow.close();
      }

      setCheckoutError(
        error && typeof error.message === "string"
          ? error.message
          : "Unable to save the order. Please try again."
      );
    } finally {
      setSubmittingOrder(false);
    }
  };

  return (
    <div className="app">
      <header className="navbar">
        <a href="#home" className="brand">
          <span className="brand-icon">✿</span>
          <span>
            <strong>SRAVANI SWEETS</strong>
            <small>Sweetness in Every Bite</small>
          </span>
        </a>

        <button
          className="menu-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          ☰
        </button>

        <nav className={menuOpen ? "nav-links open" : "nav-links"}>
          <a href="#home" onClick={() => setMenuOpen(false)}>Home</a>
          <a href="#products" onClick={() => setMenuOpen(false)}>Our Sweets</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>About Us</a>
          <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>
        </nav>

        <button
          className="cart-button"
          type="button"
          onClick={openCheckout}
        >
          🛒 Cart ({cartCount})
        </button>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-content">
            <span className="eyebrow">TRADITION • TASTE • QUALITY</span>
            <h1>
              Happiness is
              <span> Homemade Sweets!</span>
            </h1>
            <p>
              Discover delicious traditional Indian sweets,
              prepared with love and served fresh for every occasion.
            </p>
            <div className="hero-actions">
              <a href="#products" className="primary-button">
                Explore Sweets →
              </a>
              <a href="#contact" className="secondary-button">
                Contact Us
              </a>
            </div>
            <div className="hero-note">
              ✨ Made with love · Perfect for every celebration
            </div>
          </div>

          <div className="hero-art">
            <div className="hero-circle">
              <span>🍬</span>
              <span>🍮</span>
              <span>🟠</span>
              <span>🥮</span>
              <div className="hero-center">Sweet<br />Moments</div>
            </div>
            <div className="floating-label">Made with ❤️</div>
          </div>
        </section>

        <section className="features">
          <div>🍯 <span>Quality Ingredients</span></div>
          <div>🎁 <span>Special Gift Boxes</span></div>
          <div>🚚 <span>Home Delivery</span></div>
          <div>❤️ <span>Made with Love</span></div>
        </section>

        <section className="products-section" id="products">
          <div className="section-heading">
            <span className="eyebrow">OUR COLLECTION</span>
            <h2>Explore Our Delicious Sweets</h2>
            <p>Every sweet has a story. Find your favourite today!</p>
          </div>

          <div className="category-list">
            {categories.map((category) => (
              <button
                key={category}
                className={
                  selectedCategory === category
                    ? "category-button active"
                    : "category-button"
                }
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>

          <div className="product-grid">
            {productsLoading ? (
              <p className="catalog-message">Loading sweets...</p>
            ) : productsError ? (
              <p className="catalog-message catalog-error" role="alert">
                Unable to load products: {productsError}
              </p>
            ) : filteredProducts.length === 0 ? (
              <p className="catalog-message">
                No sweets are available in this category yet.
              </p>
            ) : filteredProducts.map((product) => {
              const originalPrice = Number(product.price) || 0;
              const effectivePrice = getEffectivePrice(product);
              const hasDiscount = effectivePrice < originalPrice;
              const available = isProductAvailable(product);

              return (
              <article className="product-card" key={product.id}>
                <div className="product-art">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      loading="lazy"
                    />
                  ) : (
                    <span aria-hidden="true">🍬</span>
                  )}
                  <small>
                    {product.is_featured ? "FEATURED" : "SRAVANI SPECIAL"}
                  </small>
                </div>
                <div className="product-info">
                  <span className="product-category">{product.category}</span>
                  <h3>{product.name}</h3>
                  <p>{product.description || "Freshly prepared with care."}</p>
                  <span
                    className={
                      available
                        ? "product-availability available"
                        : "product-availability unavailable"
                    }
                  >
                    {available ? "Available" : "Out of stock"}
                  </span>
                  <div className="product-bottom">
                    <div className="product-prices">
                      <strong>
                        ₹{effectivePrice.toLocaleString("en-IN")}
                        <small> / kg</small>
                      </strong>
                      {hasDiscount && (
                        <del>₹{originalPrice.toLocaleString("en-IN")}</del>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!available}
                      onClick={() => addToCart(product)}
                    >
                      {available ? "+ Add" : "Unavailable"}
                    </button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        </section>

        <section className="bulk-section">
          <div>
            <span className="eyebrow">MAKE YOUR CELEBRATION SPECIAL</span>
            <h2>Planning a Wedding or Festival?</h2>
            <p>
              Order special sweet boxes and bulk quantities
              for weddings, birthdays and celebrations.
            </p>
            <a href="#contact" className="primary-button">
              Enquire for Bulk Orders →
            </a>
          </div>
          <div className="bulk-emoji">🎁🍬🎉</div>
        </section>

        <section className="about-section" id="about">
          <span className="eyebrow">OUR STORY</span>
          <h2>Welcome to Sravani Sweets</h2>
          <p>
            We believe every celebration deserves something sweet.
            Our goal is to bring delicious traditional sweets
            to your family and make every occasion memorable.
          </p>
        </section>

        <section className="contact-section" id="contact">
          <div className="contact-content">
            <span className="eyebrow">WE ARE HERE FOR YOU</span>
            <h2>Let's Make Life Sweeter!</h2>
            <p>Contact Sravani Sweets for orders and enquiries.</p>
            <div className="contact-details">
              <div className="contact-detail">
                <h3>Visit Us</h3>
                <address>
                  Opp. Vijaya Hospital
                  <br />
                  Visakhapatnam, Visakhapatnam District
                  <br />
                  Andhra Pradesh 530017, India
                </address>
              </div>
              <div className="contact-detail">
                <h3>Call Us</h3>
                <a href="tel:+919121281853">+91 9121281853</a>
              </div>
            </div>
          </div>
          <a href="tel:+919121281853" className="primary-button">
            Call Sravani Sweets
          </a>
        </section>
      </main>

      {cartCount > 0 && (
        <div className="cart-summary">
          <div>
            <strong>{cartCount} items in cart</strong>
            <small>Estimated total: ₹{cartTotal.toLocaleString("en-IN")}</small>
          </div>
          <button type="button" onClick={openCheckout}>Continue Order →</button>
        </div>
      )}

      {checkoutOpen && (
        <div
          className="checkout-backdrop"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !submittingOrder
            ) {
              setCheckoutOpen(false);
            }
          }}
        >
          <section
            className="checkout-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
          >
            <div className="checkout-heading">
              <div>
                <span className="eyebrow">SECURE YOUR SWEET ORDER</span>
                <h2 id="checkout-title">
                  {submittedOrder ? "Order request saved" : "Checkout"}
                </h2>
              </div>
              <button
                type="button"
                className="checkout-close"
                aria-label="Close checkout"
                disabled={submittingOrder}
                onClick={() => setCheckoutOpen(false)}
              >
                ×
              </button>
            </div>

            {submittedOrder ? (
              <div className="order-confirmation" aria-live="polite">
                <span className="confirmation-icon">✓</span>
                <h3>Order {submittedOrder.orderNumber} is Pending</h3>
                <p>
                  Your order has been saved. WhatsApp is ready with the order
                  details; send the message to notify the shop. This website
                  cannot verify whether WhatsApp sent it, and the order is not
                  confirmed until the shop updates its status.
                </p>
                <a
                  className="whatsapp-order-button"
                  href={submittedOrder.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open WhatsApp message
                </a>
                <button
                  type="button"
                  className="checkout-done-button"
                  onClick={() => setCheckoutOpen(false)}
                >
                  Continue shopping
                </button>
              </div>
            ) : (
              <>
                <div className="checkout-items">
                  <h3>Your sweets</h3>
                  {cart.length === 0 ? (
                    <p>Your cart is empty. Add sweets before checkout.</p>
                  ) : (
                    cart.map((item) => (
                      <div className="checkout-item" key={item.id}>
                        <div>
                          <strong>{item.name}</strong>
                          <small>
                            ₹{item.price.toLocaleString("en-IN")} / kg
                          </small>
                        </div>
                        <div className="quantity-controls">
                          <button
                            type="button"
                            aria-label={`Remove one ${item.name}`}
                            onClick={() => changeQuantity(item.id, -1)}
                          >
                            −
                          </button>
                          <span>{item.quantity} kg</span>
                          <button
                            type="button"
                            aria-label={`Add one ${item.name}`}
                            onClick={() => changeQuantity(item.id, 1)}
                          >
                            +
                          </button>
                        </div>
                        <strong>
                          ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                        </strong>
                      </div>
                    ))
                  )}
                  <div className="checkout-total">
                    <span>Total</span>
                    <strong>₹{cartTotal.toLocaleString("en-IN")}</strong>
                  </div>
                </div>

                <form className="checkout-form" onSubmit={placeOrderOnWhatsApp}>
                  <label>
                    Full name
                    <input
                      type="text"
                      autoComplete="name"
                      minLength="2"
                      maxLength="120"
                      required
                      value={customer.name}
                      onChange={(event) =>
                        setCustomer({ ...customer, name: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Mobile number (include country code, e.g. +91)
                    <input
                      type="tel"
                      autoComplete="tel"
                      inputMode="tel"
                      required
                      value={customer.phone}
                      onChange={(event) =>
                        setCustomer({ ...customer, phone: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Full delivery address
                    <textarea
                      autoComplete="street-address"
                      minLength="10"
                      maxLength="1000"
                      required
                      rows="3"
                      value={customer.address}
                      onChange={(event) =>
                        setCustomer({
                          ...customer,
                          address: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Special instructions (optional)
                    <textarea
                      maxLength="500"
                      rows="2"
                      value={customer.instructions}
                      onChange={(event) =>
                        setCustomer({
                          ...customer,
                          instructions: event.target.value,
                        })
                      }
                    />
                  </label>

                  {checkoutError && (
                    <p className="checkout-error" role="alert">
                      {checkoutError}
                    </p>
                  )}

                  <button
                    className="whatsapp-order-button"
                    type="submit"
                    disabled={submittingOrder || cart.length === 0}
                  >
                    {submittingOrder
                      ? "Saving order..."
                      : "Order on WhatsApp"}
                  </button>
                  <p className="checkout-note">
                    Your order stays Pending until the shop confirms it.
                  </p>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      <footer className="footer">
        <h2>SRAVANI SWEETS</h2>
        <p>Sweetness in Every Bite ❤️</p>
        <small>© 2026 Sravani Sweets. All rights reserved.</small>
      </footer>
    </div>
  );
}

export default App;
