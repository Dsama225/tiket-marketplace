import { Router, type IRouter } from "express";
import { requireAdminIp } from "../lib/adminIpAllowlist";
import healthRouter from "./health";
import authRouter from "./auth";
import eventsRouter from "./events";
import cartRouter from "./cart";
import ordersRouter from "./orders";
import ticketsRouter from "./tickets";
import reviewsRouter from "./reviews";
import paymentsRouter from "./payments";
import orderClaimRouter from "./orderClaim";
import organizerRouter from "./organizer";
import staffRouter from "./staff";
import scanTokenRouter from "./scanToken";
import adminRouter from "./admin";
import adminOrganizersRouter from "./adminOrganizers";
import adminEventsRouter from "./adminEvents";
import adminOrdersRouter from "./adminOrders";
import organizerWalletRouter from "./organizerWallet";
import adminWalletsRouter from "./adminWallets";
import adminPayoutsRouter from "./adminPayouts";
import adminOpsRouter from "./adminOps";
import adminMobileRouter from "./adminMobile";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(orderClaimRouter);
router.use(eventsRouter);
router.use(cartRouter);
router.use(ordersRouter);
router.use(ticketsRouter);
router.use(reviewsRouter);
router.use(paymentsRouter);
router.use(organizerRouter);
router.use(organizerWalletRouter);
router.use(staffRouter);
router.use(scanTokenRouter);

// Toutes les routes /api/admin/* : allowlist IP en prod (VPN / egress).
router.use("/admin", requireAdminIp);
router.use(adminRouter);
router.use(adminOrganizersRouter);
router.use(adminEventsRouter);
router.use(adminOrdersRouter);
router.use(adminWalletsRouter);
router.use(adminPayoutsRouter);
router.use(adminOpsRouter);
router.use(adminMobileRouter);

export default router;
